import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decorated } from '../../cocos/assets/scripts/Decor';
import { Game } from '../../cocos/assets/scripts/Game';
import { Play } from '../../cocos/assets/scripts/Play';
import { H, Viewport, W } from '../../cocos/assets/scripts/Viewport';
import { newWorker } from '../../cocos/assets/scripts/farm/Farm';
import { layout } from '../../cocos/assets/scripts/farm/FarmMap';
import { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import { defaultFarmScale } from '../../cocos/assets/scripts/farm/FarmView';
import { tabTop } from '../../cocos/assets/scripts/ui/Navigation';
import { createStage, farmPhoto } from './stage';
import type { Recordings } from './flows';
import type { Textures } from './textures';

const farmViews = [
    // Name, player position, scale, operating fields, full scene (false uses preview art).
    ['start', layout.spawn, defaultFarmScale, false, true],
    ['production', layout.fields[1].pickup, defaultFarmScale, true, true],
    ['harvest', layout.fields[2].plot, defaultFarmScale, true, true],
    ['map', { x: layout.width / 2, y: layout.height / 2 }, 'map', true, true],
    ['land', layout.fields[0].plot, defaultFarmScale, true, true],
    ['road', layout.dispatch, defaultFarmScale, true, true],
    ['close', layout.fields[0].pickup, 1.9, true, true],
    ['loading', layout.fields[0].plot, defaultFarmScale, true, false],
    ['intro', layout.spawn, defaultFarmScale, false, false],
    ['wide', layout.spawn, .39, true, true],
] as const;

// Advance the in-game calendar so the hall layout and its blueprints stay in sync.
export function hall(day: number) {
    if (!Number.isSafeInteger(day) || day < 1) throw Error('Invalid hall day ' + day);
    const game = new Game();
    for (const field of game.farm.fields) field.open = true;
    for (;;) {
        while (game.blueprint !== undefined) {
            if (!game.build(game.blueprint)) throw Error('Cannot build machine on day ' + game.day);
        }
        if (game.day === day) return game;
        for (const order of game.current()) {
            if (!game.prepareTicket(order) || !game.deliver(order)) throw Error('Cannot deliver ' + order.id);
        }
        if (!game.confirmDay()) throw Error('Cannot settle day ' + game.day);
    }
}

export async function renderScenes(textures: Textures, root: string, rec?: Recordings) {
    const farm = join(root, 'farm'), workshop = join(root, 'workshop');
    mkdirSync(farm, { recursive: true });
    mkdirSync(workshop, { recursive: true });
    const canvas = createCanvas(W, H), ctx = canvas.getContext('2d');
    const seen = new Set<string>(), stage = createStage(canvas, textures, seen), paint = decorated(stage);
    const shots = { farm: [] as string[], workshop: [] as string[] };
    const viewport = new Viewport();
    function session(game: Game, name: string) {
        const play = new Play({ save() {}, sound() {}, music() {} }, game.save(), viewport);
        if (play.game.loadFailed) throw Error('Invalid scene save for ' + name);
        play.openFarm = () => {};
        return play;
    }
    function draw(dir: string, name: string, render: () => void | Canvas) {
        ctx.fillStyle = '#352324';
        ctx.fillRect(0, 0, W, H);
        seen.clear();
        const output = render() || canvas;
        if (!seen.size) throw Error('No art drawn in ' + name);
        writeFileSync(join(dir, name + '.png'), output.toBuffer('image/png'));
        const group = dir === farm ? 'farm' : 'workshop';
        if (rec) rec[group + '/' + name] = { frames: [...seen], logs: [] };
        shots[group].push(name);
    }

    for (const [name, position, scale, open, ready] of farmViews) {
        const game = new Game();
        Object.assign(game.farm.player, { x: position.x, y: position.y });
        game.farm.loader = open;
        if (open) for (const field of game.farm.fields) {
            field.open = true;
            Object.assign(field.line, { mill: true, input: 30, output: 5 });
            field.workers.push(newWorker(field, 0));
        }
        const screen = new FarmScreen(viewport, session(game, name), async () => {});
        await screen.enter();
        screen.sceneReady = ready;
        draw(farm, name, () => name === 'start' || name === 'intro'
            ? screen.render(stage, paint) : farmPhoto(screen, stage, canvas, position, scale));
    }

    for (const day of [2, 12, 24, 30]) {
        const name = 'hall' + day;
        const play = session(hall(day), name);
        play.selectPage('factory');
        const capture = (suffix = '') => draw(workshop, name + suffix, () => play.render(paint));
        capture();
        if (day === 2) {
            play.floor.panel = { id: 2 };
            capture('card');
            play.floor.panel = undefined;
            play.floor.camera.zoomAt(tabTop(viewport.extra), 4, [280, 520]);
            capture('zoom');
        }
        if (day === 30) {
            const f = play.game.factory;
            f.state.supplies.fill(200);
            for (let id=2; id<14; id++) f.fill(id,8);
            play.tick(8);
            capture('production');
            play.floor.panel = { id: 8 };
            capture('card');
            play.floor.panel = { id: 19 };
            capture('stock');
        }
    }
    return shots;
}

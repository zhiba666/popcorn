import { Game } from '../../cocos/assets/scripts/Game';
import { Viewport } from '../../cocos/assets/scripts/Viewport';
import { newWorker, type Spot } from '../../cocos/assets/scripts/farm/Farm';
import { layout } from '../../cocos/assets/scripts/farm/FarmMap';
import { FarmScreen } from '../../cocos/assets/scripts/farm/FarmScreen';
import { tabTop } from '../../cocos/assets/scripts/ui/Navigation';
import { setFarmScale } from './stage';
import type { Sequences } from './motion';

export async function farmMotion({ play, stage, paint, sequence, clear, tap }: Sequences) {
    const v = new Viewport(), cy = Math.round(tabTop(0) / 2);
    {
        const p = play(Game.preset('middle')), screen = new FarmScreen(v, p, async () => {});
        p.selectPage('factory');
        const arrival = sequence('arrival', 1, 6, [0, 1122, 750, 212], i => {
            p.tick([.86, .16, .064, .071, .13, .2][i], !i);
            p.render(paint, i ? undefined : { failed: false, retry() {} });
        });
        if (!arrival.has('popBank') || !arrival.has('mainRail')) throw Error('Missing load transition');
        for (const page of ['farm', 'factory', 'board'] as const) {
            p.selectPage(page);
            if (page === 'farm') await screen.enter();
            const frames = sequence('nav-' + page, 1, 6, [0, 1142, 750, 192], i => {
                const dt = [.02, .055, .084, .091, .081, .135][i];
                if (page === 'farm') {
                    screen.tick(dt);
                    screen.render(stage, paint);
                } else {
                    p.tick(dt);
                    p.render(paint);
                }
            });
            if (!frames.has('mainRail') || !frames.has(page === 'farm' ? 'uiLeaf' : 'uiPop'))
                throw Error('Missing navigation art: ' + page);
        }
    }
    async function visit(open: boolean) {
        const p = play(new Game());
        p.selectPage('farm');
        const { farm } = p.game;
        if (open) for (const field of farm.fields) field.line.mill = field.open = true;
        const screen = new FarmScreen(v, p, async () => {});
        await screen.enter();
        const render = () => screen.render(stage, paint);
        function center({ x, y }: Spot, scale: number) {
            setFarmScale(screen, scale);
            Object.assign(farm.player, { x, y });
            screen.view.relocate(farm);
        }
        return { screen, farm, render, center, game: p.game };
    }

    {
        const { screen, farm, render, game } = await visit(true);
        Object.assign(farm.player, layout.institute);
        screen.view.relocate(farm);
        game.coins = 1000;
        screen.tick(1.24);
        const open = sequence('research-drawer', 3, 2, [0, 80, 750, 1130], i => {
            screen.tick([.16, .11, .08, .058, .07, .12][i]);
            render();
        });
        if (!open.has('researchInstitute') || !open.has('upgradeTitle') || !screen.upgradeOpen)
            throw Error('Missing research entrance or drawer');
        tap(screen, farm.fields[4].plot.name);
        clear();
        render();
        tap(screen, '研发');
        const bought = sequence('research-price', 2, 3, [0, 651, 750, 560], i => {
            screen.tick([.02, .067, .09, .11, .13, .21][i]);
            render();
        });
        if (!bought.has('uiDone') || !bought.has('uiSpark') || game.coins ||
            !farm.fields[4].line.researched || farm.fields[0].line.researched)
            throw Error('Incorrect research purchase');
    }
    {
        const { screen, farm, center, render } = await visit(true);
        center(layout.dispatch, .67);
        screen.tick(.58);
        farm.goods[0] = 1;
        farm.packProcessed = true;
        farm.packArea = 0;
        farm.control(.8);
        const frames = sequence('farm-courier', 2, 4, [63, 1208, 396, 126], i => {
            screen.tick([.21, .19, .12, .13, .14, .15, .28, .21][i]);
            render();
        });
        if (!frames.has('farmCourier') || !frames.has('courierTire') || farm.shipped[0] !== 1)
            throw Error('Missing farm shipment');
    }
    {
        const { screen, farm, center, render } = await visit(true);
        center(layout.spawn, .67);
        const mixed = sequence('backpack', 3, 3, [415, 0, 286, 272], i => {
            if (i === 1) farm.bags[1] = 4;
            if (i === 2) farm.bags[3] = 15;
            if (i === 3) farm.goods[1] = 9;
            if (i === 4) {
                farm.bags.fill(8);
                farm.goods.fill(7);
            }
            if (i === 5) farm.goods[0] += farm.capacity - farm.pack;
            if (i === 8) farm.skills.bag++;
            screen.tick(.015);
            screen.tick([.54, .13, .12, .16, .27, .065, .17, .42, .105][i]);
            render();
        });
        if (!mixed.has('fullPack') || !mixed.has('farmToast') || farm.pack !== 128)
            throw Error('Missing mixed backpack');
    }

    {
        const { screen, farm, center, render } = await visit(false);
        const { gate } = layout.fields[0];
        center({ x: gate.x - 221, y: gate.y + 185 }, 1.08);
        const birds = sequence('sparrows', 3, 4, [188, 86, 551, 467], i => {
            if (i === 3) farm.player.y = gate.y + 125;
            if (i === 9) farm.player.x = gate.x - 406;
            const dt = [.1, .37, .56, .04, .062, .056, .25, .25, .4, 1.8, .45, .48][i];
            farm.visualClock += dt;
            screen.view.follow(farm, dt);
            render();
        });
        for (let pose = 0; pose < 6; pose++) {
            if (!birds.has('sparrow' + pose)) throw Error('Missing sparrow pose ' + pose);
        }

        center({ x: layout.width / 2, y: layout.dispatch.y }, 1.87);
        // Start in each of the five distinct orientations. The other three mirror these.
        sequence('walk', 4, 5, [250, cy - 174, 250, 205], i => {
            const direction = Math.floor(i / 4);
            farm.facing = (['front', 'right', 'back', 'right', 'right'] as const)[direction];
            farm.heading = [2, 0, -2, 1, -1][direction] * Math.PI / 4;
            farm.steps = 18 * (i % 4) + 6;
            farm.moving = true;
            farm.visualClock = i / 10;
            screen.view.follow(farm, .1);
            render();
        });
        farm.stop();
        farm.facing = 'front';
        farm.heading = Math.PI / 2;
        screen.view.relocate(farm);
        sequence('wave', 4, 2, [250, cy - 179, 250, 210], i => {
            screen.tick([2.76, 1.98, .18, .1, .18, .24, .44, .26][i]);
            render();
        });
        const pool = { x: 230, y: layout.fields[4].plot.top + 77 };
        center({ x: pool.x, y: pool.y + 169 }, 1.32);
        sequence('duck', 3, 2, [142, cy - 329, 465, 242], i => {
            farm.visualClock = [1.53, 3.4, 5, 5.23, 5.88, 6.17][i];
            render();
        });
        sequence('wade', 3, 2, [195, cy - 181, 360, 295], i => {
            center({ x: pool.x + 194 - 67 * i, y: pool.y + 6 }, 1.5);
            farm.visualClock = i / 4;
            farm.facing = 'left';
            farm.heading = Math.PI;
            farm.moving = true;
            farm.steps = i * 67;
            render();
        });
        farm.stop();
        center({ x: layout.width / 2, y: layout.height / 2 }, .268);
        sequence('valley', 2, 2, [0, cy - 342, 750, 684], i => {
            screen.sceneReady = i % 2 === 1;
            for (const f of farm.fields) f.open = f.line.mill = i >= 2;
            screen.view.relocate(farm);
            render();
        });
    }

    {
        const { screen, farm, render } = await visit(true);
        Object.assign(farm.player, { x: 2160, y: 1200 });
        farm.bags[0] = 12;
        screen.view.relocate(farm);
        const steer = sequence('compass', 2, 3, [0, 950, 750, 267], i => {
            if (i === 1 || i === 3) screen.down(i === 1 ? 585 : 158, 1118);
            if (i === 1 || i === 2) screen.move(585 + (i === 1 ? -60 : 55), 1075);
            if (i === 3) screen.move(202, 1151);
            if (i >= 4) {
                farm.bags[0] = 0;
                if (i === 4) farm.bags[3] = 9;
                if (i === 5) farm.goods[1] = 2;
            }
            screen.tick(.067);
            render();
            if (i === 2 || i === 3) screen.cancel();
        });
        for (const id of ['compassDial', 'compassNeedle', 'rgBasket', 'farm34', 'farm35']) {
            if (!steer.has(id)) throw Error('Missing direction control: ' + id);
        }
    }
    {
        const { screen, farm, center, render, game } = await visit(false);
        const home = layout.officeBuilding;
        center({ x: home.x, y: home.y + 169 }, 1.75);
        game.cash = 10000;
        sequence('clerk', 3, 2, [143, cy - 540, 465, 370], i => {
            if (i) farm.fields[0].open = farm.fields[0].line.mill = true;
            farm.visualClock = [0, 3.1, 4.1, 6, 6.34, 6.7][i];
            if (i === 3) {
                setFarmScale(screen, 1.75, { x: home.x, y: home.y + 169 });
                Object.assign(farm.player, layout.office);
            }
            if (i === 5) farm.loader = true;
            screen.view.follow(farm, .25);
            render();
        });
        farm.loader = false;
        center(layout.office, 1);
        screen.tick(1.62);
        screen.tick(.32);
        clear();
        render();
        tap(screen, '发货区');
        clear();
        render();
        // Use the actual purchase controls. The first capture is the held button.
        farm.loader = true;
        screen.down(615, 938);
        sequence('training', 2, 3, [0, 773, 750, 262], i => {
            if (i === 1) screen.up(615, 938);
            screen.tick([.06, .06, .14, .19, .1, .22][i]);
            render();
        });
        if (!farm.loadLevel) throw Error('Upgrade was not applied');
    }

    {
        const { screen, center, render, farm, game } = await visit(false);
        game.cash = 100;
        const mill = farm.fields[0].stations.find(s => s.action === 'mill')!;
        center(mill, 1.52);
        const posted = sequence('funding', 4, 2, [174, cy - 154, 402, 340], i => {
            screen.tick([.05, .38, .22, .21, .24, .24, .15, .28][i]);
            render();
        });
        if (!posted.has('fundMeter') || !farm.fields[0].line.mill) throw Error('No mill funded');
        const gate = farm.fields[0].stations.find(s => s.action === 'unlock')!;
        center(gate, 1.28);
        const gateArt = sequence('gate', 4, 2, [191, cy - 220, 368, 383], i => {
            screen.tick([.1, .35, .35, .26, .27, .19, .21, .52][i]);
            render();
        });
        if (!gateArt.has('workMeter') || !farm.fields[0].open) throw Error('No gate opened');
    }

    {
        const { screen, farm, center, render } = await visit(false);
        // The pasture lock and trough are rendered into both dormant surfaces.
        farm.fields[0].open = farm.fields[0].line.mill = true;
        const field = farm.fields[1];
        field.line.mill = true;
        center({ x: field.plot.x + 65, y: field.plot.y }, 1.3);
        Object.assign(farm.player, field.gate);
        setFarmScale(screen, 1.3, { x: field.plot.x + 65, y: field.plot.y });
        const locks = sequence('field-lock', 5, 2, [234, cy - 224, 282, 372], i => {
            screen.sceneReady = i >= 5;
            field.open = i % 5 !== 0;
            screen.view.follow(farm, [.03, .08, .075, .115, .19][i % 5]);
            render();
        });
        for (const id of ['milkLocked', 'milkLockedPreview', 'milkBed', 'milkRailL']) {
            if (!locks.has(id)) throw Error('Missing lock: ' + id);
        }
    }
    {
        const { screen, farm, render } = await visit(false);
        const fields = farm.fields;
        screen.sceneReady = true;
        const fence = sequence('fences', 6, 2, [135, cy - 178, 480, 282], i => {
            const row = Math.floor(i / 6), frame = i % 6;
            const field = fields[row ? 1 : 2], {x, top, height} = field.plot;
            field.line.mill = true;
            if (!frame) {
                setFarmScale(screen, 1.56, {x, y:top+height});
                Object.assign(farm.player, field.gate);
                screen.view.relocate(farm);
            }
            field.open = frame > 0;
            screen.view.follow(farm, [.12, .08, .135, .15, .16, .39][frame]);
            render();
        });
        for (const id of ['caneRailL', 'caneRailR', 'milkRailL', 'milkRailR']) {
            if (!fence.has(id)) throw Error('Missing fence: ' + id);
        }
    }
    for (const [area, set] of [[1, 'pail'], [3, 'berryPick'], [5, 'reach'], [7, 'reach']] as const) {
        const { screen, farm, render } = await visit(true);
        const field = farm.fields[area], plant = field.plants[Math.floor(field.plants.length / 2)];
        const side = area === 7 ? -1 : 1;
        farm.facing = side < 0 ? 'left' : 'right';
        farm.heading = side < 0 ? Math.PI : 0;
        Object.assign(farm.player, { x: plant.x - 27 * side, y: plant.y + 25 });
        setFarmScale(screen, 2.1, { x: farm.player.x, y: farm.player.y - 40 });
        screen.view.relocate(farm);
        const hands = sequence('pick-' + field.plot.kind, 4, 3, [219, cy - 152, 312, 302], i => {
            if (i === 3) {
                for (let step = 0; !farm.pack && step < 120; ++step) screen.tick(1 / 60);
                if (!farm.pack) throw Error('Empty basket ' + field.plot.kind);
            }
            const dt = [0, .038, .135, .044, .096, .125, .09, .048, .064, .048, .047, .078][i];
            if (dt) screen.tick(dt);
            render();
        });
        for (let i = 0; i < 4; ++i) if (!hands.has(set + i)) throw Error('Missing harvest gesture ' + set + i);
    }
    const { screen, farm, center, render } = await visit(true);
    const dairy = farm.fields[1];
    const cow = dairy.plants[Math.floor(dairy.plants.length / 2)];
    setFarmScale(screen, 1.82, cow);
    sequence('dairy', 3, 2, [213, cy - 196, 324, 249], i => {
        const offset = dairy.plants.indexOf(cow) * 2.19;
        farm.visualClock = 87 + [0, 2.43, 5.23, 5.45, 7, 8.25][i] - offset;
        cow.readyAt = i === 4 ? farm.clock + cow.cycle - .15 : 0;
        render();
    });
    const rest = sequence('pasture', 4, 3, [239, cy - 171, 272, 207], i => {
        const age = [.26, .55, .82, 1.19, 2.14, 6.75, 10.1, 13.72,
            cow.cycle - .45, cow.cycle - .27, cow.cycle - .07, cow.cycle][i];
        farm.visualClock = 87 + age - dairy.plants.indexOf(cow) * 2.19;
        cow.readyAt = farm.clock + cow.cycle - age;
        render();
    });
    for (const id of ['cowKneel', 'cowSit', 'cowNap', 'cowNibble'])
        if (!rest.has(id)) throw Error('Missing calf pose ' + id);
    for (const [area, field] of farm.fields.entries()) {
        const { plot } = field;
        const point = field.plants[Math.floor(plot.rows / 2) * plot.cols + Math.floor(plot.cols / 3)];
        center(point, 1.21);
        farm.rewards.length = 0;
        farm.bags.fill(0);
        for (let step = 0; point.readyAt <= farm.clock && step < 120; ++step) screen.tick(1 / 60);
        if (point.readyAt <= farm.clock) throw Error('Harvest did not start on ' + plot.name);
        sequence('field-' + area, 3, 2, [140, cy - 230, 470, 414], i => {
            if (i < 3) screen.tick([.016, .11, .17][i]);
            else {
                farm.stop();
                farm.rewards.length = 0;
                const wait = [plot.grow - .65, 4, 0][i - 3];
                for (const plant of field.plants) {
                    plant.ground = 0;
                    plant.readyAt = farm.clock + wait;
                }
            }
            render();
        });
    }
    farm.bags.fill(0);
    // Distant beds batch four adjacent plants. Check their seams against the single cuts.
    center({ x: layout.width / 2, y: layout.height / 2 }, .28);
    sequence('stubble', 1, 2, [0, cy - 330, 750, 660], i => {
        for (const field of farm.fields) for (const plant of field.plants) {
            plant.readyAt = i ? 0 : farm.clock + plant.cycle - 1;
        }
        render();
    });
    farm.stop();
    for (const { line } of farm.fields) line.feed(12);
    sequence('mills', 4, 2, [203, cy - 196, 344, 342], i => {
        const { mill } = layout.fields[i];
        center({ x: mill.x - 230, y: mill.y + 132 }, 1.1);
        setFarmScale(screen, 1.1, mill);
        farm.fields[i].line.advance(.58);
        screen.view.follow(farm, .05);
        render();
    });

    {
        const { screen, farm, render, center, game } = await visit(true);
        const field = farm.fields[1], { line } = field;
        const pad = field.stations.find(s => s.action === 'mill')!;
        center({ x: pad.x - 221, y: pad.y + 90 }, 1.52);
        setFarmScale(screen, 1.52, pad);
        const markers = sequence('mill-stations', 3, 2, [237, cy - 138, 276, 268], i => {
            game.cash = i === 0 ? 0 : 100;
            if (i === 2) {
                line.millLevel = line.option('millLevel').max;
                line.priceLevel = line.option('priceLevel').max;
            }
            if (i === 3) game.supply.state.genes[0] = 6;
            if (i === 5) {
                Object.assign(farm.player, { x: pad.x, y: pad.y });
                screen.view.relocate(farm);
            }
            screen.tick(.24);
            render();
        });
        for (const id of ['millIdle', 'upgradeArrow', 'millMaster', 'stationActive'])
            if (!markers.has(id)) throw Error('Missing station ' + id);
    }

    // Keep the same world-space framing across the handoff and the packet arc.
    const { mill, intake } = layout.fields[0];
    const field = farm.fields[0], { line } = field;
    const fixed = (x: number, y: number, scale: number) => setFarmScale(screen, scale, { x, y });
    Object.assign(farm.player, { x: mill.x - 295, y: mill.y + 200 });
    fixed(mill.x + 91, mill.y, 1);
    screen.view.relocate(farm);
    sequence('packing', 3, 2, [126, cy - 188, 498, 331], i => {
        if (!i) line.advance(line.millSeconds * (1 - line.millProgress) - .06);
        screen.tick([.01, .07, .11, .11, .13, .23][i]);
        render();
    });
    fixed(intake.x, intake.y + 18, 1.45);
    const worker = newWorker(field, 0);
    field.workers.push(worker);
    Object.assign(worker, { x: intake.x - 98, y: intake.y, right: true });
    screen.view.relocate(farm);
    sequence('crew', 4, 3, [163, cy - 155, 424, 275], i => {
        worker.x += 17.1;
        worker.bag = i >= 6 ? 8 : 0;
        worker.returning = i >= 6;
        worker.actionTime = [4, 10].includes(i) ? .34 : [5, 11].includes(i) ? .11 : 0;
        farm.clock = Math.floor(farm.clock) + 1;
        farm.visualClock += .12;
        screen.view.follow(farm, .33);
        render();
    });
    fixed(intake.x, intake.y - 125, 1.85);
    Object.assign(worker, { x: intake.x, y: intake.y - 150, right: true,
        bag: 0, actionTime: 0, returning: false });
    // Step both ways through exactly one complete stride with the same load.
    screen.view.relocate(farm);
    const turns = sequence('crew-turns', 4, 2, [239, cy - 224, 272, 348], i => {
        worker.y += i < 4 ? 17.01 : -17.01;
        worker.bag = 4;
        farm.clock += .25;
        farm.visualClock += .13;
        screen.view.follow(farm, .13);
        render();
    });
    for (let i = 12; i < 20; i++) if (!turns.has('farmWorker' + i)) throw Error('Missing stride ' + i);
    for (let n = 1; n < 3; n++) field.workers.push(newWorker(field, n));
    for (const w of field.workers) Object.assign(w, intake, { bag: 0, returning: false, right: true });
    screen.view.relocate(farm);
    fixed(intake.x, intake.y, 1.49);
    sequence('crew-room', 2, 3, [0, cy - 158, 750, 316], i => {
        farm.visualClock = [1, 3.12, 6.18, 6.38, 6.57, 7][i];
        if (i >= 4) for (const w of field.workers)
            Object.assign(w, { bag: 5, returning: true, actionTime: i === 4 ? .35 : .12 });
        farm.clock = Math.floor(farm.clock) + 1;
        screen.view.follow(farm, .12);
        render();
    });
    field.workers.length = 0;
    {
        const { screen, center, farm, render } = await visit(true);
        center(layout.dispatch, 1.9);
        setFarmScale(screen, 1.9, layout.truck);
        farm.visualClock = 4.38;
        farm.goods[0] = 1;
        farm.packProcessed = true;
        farm.packArea = 0;
        // Put one sack in the queue and watch the same vehicle loaded, sent and returned.
        farm.control(.6);
        sequence('driver', 2, 5, [38, cy - 198, 674, 333], i => {
            screen.tick([.03, .17, .097, .155, .119, .113, .107, .66, .21, .29][i]);
            render();
        });
        if (farm.shipped[0] !== 1 || farm.waiting) throw Error('Missed truck');
        for (const loader of [false, true]) {
            farm.loader = loader;
            farm.goods[2] = 1;
            farm.packProcessed = true;
            farm.packArea = 2;
            farm.control(.6);
            setFarmScale(screen, 1.02, { x: layout.dispatch.x, y: layout.truck.y + 148 });
            sequence(loader ? 'pitch' : 'toss', 4, 2, [90, cy - 397, 572, 665], i => {
                screen.tick(i === 0 ? loader ? .1 : .2 : i === 7 ? .105 : .054);
                render();
            });
            screen.tick(1.48);
        }
    }
    {
        const { screen, farm, render, center } = await visit(true);
        farm.loader = true;
        const point = { x: layout.dispatch.x + 186, y: layout.dispatch.y - 59 };
        center(layout.dispatch, 1.86);
        setFarmScale(screen, 1.86, point);
        farm.goods[0] = 9;
        farm.packProcessed = true;
        farm.packArea = 0;
        farm.control(2);
        sequence('loader-hands', 4, 2, [211, cy - 221, 328, 249], i => {
            screen.tick([.008, .063, .082, .102, .08, .057, .073, .08][i]);
            render();
        });
    }
    const dock = layout.dispatch;
    center(dock, 1);
    fixed(dock.x, dock.y - 296, .96);
    farm.loader = true;
    farm.goods[0] = 1;
    farm.goods[3] = 1;
    farm.packProcessed = true;
    farm.packArea = 3;
    sequence('dispatch', 2, 4, [53, cy - 250, 644, 501], i => {
        screen.tick([.12, .32, .3, .22, .21, .17, .42, .41][i]);
        render();
    });
}


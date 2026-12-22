import type { Brush } from './FarmSprites';
import type { Game } from '../Game';
import { numberText } from '../Paint';
import { W } from '../Viewport';
import type { UpgradeKey } from './Farm';
import { terrain } from './FarmData';
import { farmBrush } from './FarmFieldArt';
import { frameHeight, produce, shadow, spark, sprite } from './FarmSprites';

const rows = [
    ['soil', '土壤改良', '秒'],
    ['variety', '优良品种', '份/株'],
    ['expansion', '农田扩建', '格'],
    ['house', '农舍建设', '岗位'],
    ['quality', '品质培育', '钞票/份'],
] as const;
const panelHeight = 1000, left = 28;
const panelTop = (height: number) => (height - panelHeight) / 2;
const farmButtons = rows.map((_, i) => 214 + i * 168);
const buttonX = 604, closeX = 652, closeY = 70;
const ink = '#542f1e', green = '#186447', cream = '#fff7df';
type Action = number | 'close' | 'outside';

function hit(x: number, y: number, height: number, buttons: readonly number[]): Action | undefined {
    y -= panelTop(height);
    if (x < left || x > W - left || y < 0 || y > panelHeight) return 'outside';
    if (Math.abs(x - closeX) <= 44 && Math.abs(y - closeY) <= 43) return 'close';
    if (Math.abs(x - buttonX) <= 80) {
        const row = buttons.findIndex(cy => Math.abs(y - cy) <= 56);
        if (row >= 0) return row;
    }
}

function icon(p: Brush, area: number, key: UpgradeKey, x: number, y: number) {
    sprite(p, shadow, x, y + 34, 100, 22, .45);
    switch (key) {
        case 'soil':
            sprite(p, 'rgDirt', x, y + 22, 108, 50);
            sprite(p, 'rgSprout', x, y - 10, 90);
            break;
        case 'variety':
            produce(p, area, x - 19, y - 6, 79);
            produce(p, area, x + 19, y + 8, 74);
            break;
        case 'expansion':
            sprite(p, 'rgBush', x + 10, y - 13, 87, 60);
            sprite(p, 'rgRail', x, y + 10, 101, 57);
            sprite(p, 'rgFlowers', x - 27, y + 22, 47, 37);
            break;
        case 'house': {
            const { restored, rotor } = terrain.fields[area].building;
            const h = frameHeight(restored.frame, 100);
            sprite(p, restored.frame, x, y + 41 - h / 2, 100, h);
            if (rotor) sprite(p, rotor.frame, x, y + 3, 94);
            break;
        }
        case 'quality':
            produce(p, area, x, y + 1, 88);
            sprite(p, spark, x + 32, y - 27, 40);
            sprite(p, spark, x - 38, y + 10, 27);
            sprite(p, spark, x - 28, y - 32, 20);
            break;
    }
}

export function upgradeButton(p: Brush, y: number, cost: number, enabled: boolean, pressed: boolean,
                              label = '升级', complete = '满级') {
    const x = buttonX;
    const rim = enabled ? '#155a3d' : '#9e8666';
    const face = enabled ? '#27855a' : '#d9ccaf';
    const color = enabled ? cream : '#69563d';
    const offset = enabled && pressed ? 5 : 0;
    p.box(x - 80, y - 52, 160, 108, 25, rim);
    y += offset;
    p.box(x - 77, y - 49, 154, 96, 22, enabled ? '#7ce09a' : '#f7ebd0');
    p.box(x - 77, y - 43, 154, 90, 20, face);
    if (!cost) {
        p.text(complete, x, y, 31, color);
        return;
    }
    p.text(label, x, y - 21, 30, color);
    const price = numberText(cost);
    const width = Math.min(90, price.length * 16);
    p.art('icons', 0, x - width / 2 - 3, y + 17, 40);
    p.text(price, x + 19, y + 21, 27, color, true, 'center', 90);
}

type UpgradeInfo = { level: number; max: number; current: number; next: number; cost: number };

export function upgradeRow(p: Brush, cy: number, name: string, unit: string,
                           info: UpgradeInfo, coins: number, pressed: boolean) {
    const { level, max, current, next, cost } = info;
    const full = level === max;
    const value = (n: number) => n + (unit === '%' || !unit ? '' : ' ') + unit;
    p.box(355, cy - 54, 115, 42, 21, full ? '#ffe096' : '#f2dfb6');
    p.text(name, 192, cy - 33, 34, ink, true, 'left');
    p.text(level + ' / ' + max + ' 级', 413, cy - 33, 24, '#79491e');
    p.text(value(current), 192, cy + 30, 26, full ? green : '#805b3c', true, 'left', 123);
    if (!full) {
        p.text('→', 337, cy + 30, 32, '#aa8247');
        p.text(value(next), 370, cy + 30, 27, green, true, 'left', 136);
    }
    upgradeButton(p, cy, cost, !full && coins >= cost, pressed);
}

export abstract class UpgradePanel {
    private press?: { x: number; y: number; height: number };
    protected abstract buttons(game: Game): readonly number[];
    protected abstract buy(game: Game, row: number): boolean;

    down(x: number, y: number, height: number) {
        this.press = { x, y, height };
    }

    cancel() {
        this.press = undefined;
    }

    private pressed(buttons: readonly number[]) {
        if (this.press) return hit(this.press.x, this.press.y, this.press.height, buttons);
    }

    up(x: number, y: number, height: number, game: Game): 'close' | 'changed' | undefined {
        const buttons = this.buttons(game);
        const id = this.pressed(buttons);
        this.cancel();
        if (id === undefined || id !== hit(x, y, height, buttons)) return;
        if (id === 'close' || id === 'outside') return 'close';
        if (this.buy(game, id)) return 'changed';
    }

    protected frame(drawing: Brush, game: Game, height: number, bleed: number, title: string,
                    portrait: (p: Brush, x: number, y: number) => void) {
        const p = farmBrush(drawing), top = panelTop(height);
        const pressed = this.pressed(this.buttons(game));
        const w = W - 2 * left;
        p.box(0, -bleed, W, height + bleed, 0, '#092b23b8');
        p.box(left, top + 9, w, panelHeight, 38, '#492414');
        p.box(left, top, w, panelHeight, 38, '#904722');
        p.box(left + 5, top + 5, w - 10, panelHeight - 10, 33, '#f6bb66');
        p.box(left + 11, top + 11, w - 22, panelHeight - 22, 27, cream);

        const y = top + closeY;
        p.box(49, y - 49, W - 98, 102, 22, '#134834');
        p.box(49, y - 49, W - 98, 96, 22, green);
        p.box(376, y - 29, 210, 58, 29, '#103f31');
        p.box(closeX - 33, y - 34, 66, 69, 21, '#82341f');
        p.box(closeX - 33, y - 34, 66, 63, 21, '#ffb06f');
        p.box(closeX - 33, y - 30, 66, 60, 20, pressed === 'close' ? '#b64227' : '#d85833');
        portrait(p, 106, y - 1);
        p.text(title, 166, y, 38, cream, true, 'left', 201);
        p.art('icons', 0, 399, y - 6, 69);
        p.text(numberText(game.coins), 499, y, 29, '#ffeb9a', true, 'center', 146);
        p.text('×', closeX, y - 2, 47, cream);

        return { p, top, pressed };
    }
}

export class FarmUpgrades extends UpgradePanel {
    constructor(readonly area: number) { super(); }
    protected buttons() { return farmButtons; }
    protected buy(game: Game, row: number) {
        return game.upgrade(this.area, rows[row][0]);
    }

    render(drawing: Brush, game: Game, height: number, bleed: number) {
        const area = this.area, field = game.farm.fields[area];
        const { p, top, pressed } = this.frame(drawing, game, height, bleed, field.plot.name,
            (brush, x, y) => produce(brush, area, x, y, 80));
        rows.forEach(([key, name, unit], i) => {
            const cy = top + farmButtons[i];
            if (i) p.box(70, cy - 84, W - 140, 3, 1, '#efd7a9');
            p.box(59, cy - 57, 114, 114, 57, '#f8e8bd');
            icon(p, area, key, 116, cy);
            upgradeRow(p, cy, name, unit, game.upgradeInfo(area, key), game.coins, pressed === i);
        });
    }
}

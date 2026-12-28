import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { button, type Hit } from '../cocos/assets/scripts/Ui';
import { drawSettings } from '../cocos/assets/scripts/ui/SettingsDialog';
import { drawWarehouse } from '../cocos/assets/scripts/ui/WarehouseDialog';
import { recorder } from './cocosDrawing';

test('both audio switches keep their full touch area and reverse knob and label when toggled', () => {
    const art = recorder(), settings = { music: true, sound: false };
    const hits: Parameters<Hit>[] = [];
    const dialog = { p: art.p, hit: (...args: Parameters<Hit>) => hits.push(args), close() {} };
    for (const musicOn of [true, false]) {
        hits.length = 0;
        art.clear();
        drawSettings(dialog, settings, key => { settings[key] = !settings[key]; }, () => {});
        const switches = hits.filter(([x]) => x === 420);
        deepStrictEqual(switches.map(row => row.slice(0, 4)), [[420, 564, 171, 69], [420, 671, 171, 69]]);
        ok(!art.images.includes('stone'));
        for (const [i, [x, y, w, h, tap]] of switches.entries()) {
            const on = i === 0 ? musicOn : !musicOn;
            const knob = art.sprites.find(s => s.sprite === 'round' && s.y > y && s.y < y + h);
            const label = art.labels.get(on ? '开启' : '关闭');
            ok(knob && label && label[1] > y && label[1] < y + h);
            equal(knob.x > x + w / 2, on);
            ok(Math.abs(knob.x - label[0]) > knob.width);
            tap();
            equal(settings[i === 0 ? 'music' : 'sound'], !on);
        }
    }
});

test('disabled buttons and blocked warehouse withdrawals show the inactive skin without a touch target', () => {
    const art = recorder(), hits: Parameters<Hit>[] = [];
    const hit: Hit = (...args) => hits.push(args);
    button(art.p, hit, '取出', 90, 120, 100, 56, () => {}, false);
    ok(art.images.includes('stone'));
    equal(hits.length, 0);
    art.clear();
    drawWarehouse({ p: art.p, hit, close() {} }, [{ kind: 'goods', product: 0, level: 1 }], false, () => {});
    ok(art.images.includes('stone'));
    equal(hits.length, 1); // Close is the only active control.
});

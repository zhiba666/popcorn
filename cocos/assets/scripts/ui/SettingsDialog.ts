import type { Game } from '../Game';
import { button, finish, green, ink, ivory } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawSettings(dialog: Dialog, settings: Pick<Game, 'music' | 'sound'>,
                             toggle: (name: 'music' | 'sound') => void, restart: () => void) {
    const { p, hit } = dialog;
    const y = frame(dialog, '设置', 516);
    const option = (name: 'music' | 'sound', dy: number) => {
        const on = settings[name], x = 420, top = y + dy - 33, w = 171, h = 64;
        const knob = on ? x + w - h / 2 : x + h / 2;
        const label = x + (w - h) / 2 + (on ? 0 : h);
        p.text(name === 'music' ? '背景音乐' : '游戏音效', 238, y + dy, 29, ink);
        // The same brass rim and movable ivory knob stay visible in both states.
        finish(p, 'slot', x, top, w, h, 21);
        if (on) {
            p.box(x + 9, top + 9, w - 18, h - 18, 8, '#065746de');
            p.box(x + 10, top + 12, w - 20, h - 22, 7, '#11936b97');
            p.box(x + 18, top + h - 13, w - 36, 2, 1, '#77ebba80');
        }
        p.box(knob - 25, top + 10, 50, 50, 25, '#30140680');
        finish(p, 'ledger', knob - 24, top + 7, 48, 48, 24);
        p.box(knob - 12, top + 16, 15, 6, 3, '#fffef2');
        p.text(on ? '开启' : '关闭', label, top + h / 2, 26, ivory);
        hit(x, top, w, h + 5, () => toggle(name));
    };
    option('music', 188);
    option('sound', 295);
    p.box(144, y + 378, 462, 75, 22, '#ffdfc7');
    p.text('删档重开', 375, y + 416, 26, '#a0392c');
    hit(144, y + 378, 462, 75, restart);
}

export function confirmRestart(dialog: Dialog, completed: number, total: number, confirm: () => void) {
    const { p, hit, close } = dialog;
    const y = frame(dialog, '确认删档重开？', 420);
    p.text('已完成 ' + completed + ' / ' + total + ' 单', 375, y + 115, 28, green);
    p.text('将清空棋盘、订单、工厂、农庄进度和全部资源', 375, y + 165, 24, ink);
    p.text('删除后无法恢复，音乐和音效设置会保留', 375, y + 210, 25, '#a0392c');
    button(p, hit, '取消', 116, y + 248, 236, 74, close);
    button(p, hit, '确认重开', 392, y + 248, 236, 74, confirm, true, 26, 'danger');
}

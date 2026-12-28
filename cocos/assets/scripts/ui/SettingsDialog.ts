import type { Game } from '../Game';
import { button, enamel, finish, green, ink, ivory, paperSlip } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawSettings(dialog: Dialog, settings: Pick<Game, 'music' | 'sound'>,
                             toggle: (name: 'music' | 'sound') => void, restart: () => void,
                             elapsed: (name: 'music' | 'sound') => number = () => 1) {
    const { p, hit } = dialog;
    const y = frame(dialog, '设置', 516);
    const option = (name: 'music' | 'sound', dy: number) => {
        const on = settings[name], x = 420, top = y + dy - 33, w = 171, h = 64;
        const t = Math.min(1, elapsed(name) / .18), ease = t * t * (3 - 2 * t);
        const at = on ? ease : 1 - ease;
        const knob = x + h / 2 + (w - h) * at;
        const label = x + (w - h) / 2 + (on ? 0 : h);
        paperSlip(p, 104, y + dy - 46, 542, 92);
        p.image?.(name === 'music' ? 'uiMusic' : 'uiSound', 166, y + dy, 57, 57, on ? 1 : .55,
            .19 * Math.sin(2 * Math.PI * t));
        p.text(name === 'music' ? '背景音乐' : '游戏音效', 284, y + dy, 29, ink);
        if (p.image) {
            enamel(p, 'cocoa', x + w / 2, top + h / 2, w, h);
            enamel(p, 'jade', x + w / 2, top + h / 2, w, h, at);
        } else finish(p, on ? 'mint' : 'slot', x, top, w, h, 21);
        // Fade the new state in as soon as the moving knob has cleared the label.
        const alpha = Math.round(255 * Math.max(0, 2 * ease - 1));
        if (alpha) p.text(on ? '开启' : '关闭', label, top + h / 2, 26, ivory + alpha.toString(16).padStart(2, '0'));
        finish(p, 'ledger', knob - 25, top + 7, 50, 50, 25);
        hit(x, top, w, h + 5, () => toggle(name));
    };
    option('music', 188);
    option('sound', 295);
    if (p.image) enamel(p, 'custard', 375, y + 416, 462, 75);
    else p.box(144, y + 378, 462, 75, 22, '#ffdfc7');
    p.text('删档重开', 375, y + 416, 26, '#a0392c');
    hit(144, y + 378, 462, 75, restart);
}

export function confirmRestart(dialog: Dialog, completed: number, total: number, confirm: () => void) {
    const { p, hit, close } = dialog;
    const y = frame(dialog, '确认删档重开？', 420);
    p.text('已完成 ' + completed + ' / ' + total + ' 单', 375, y + 119, 28, green);
    p.text('将清空棋盘、订单、工厂、农庄进度和全部资源', 375, y + 165, 24, ink);
    p.text('删除后无法恢复，音乐和音效设置会保留', 375, y + 210, 25, '#a0392c');
    button(p, hit, '取消', 116, y + 248, 236, 74, close);
    button(p, hit, '确认重开', 392, y + 248, 236, 74, confirm, true, 26, 'danger');
}

import type { Game } from '../Game';
import { button, green, ink } from '../Ui';
import { frame } from './Dialog';
import type { Dialog } from './Dialog';

export function drawSettings(dialog: Dialog, settings: Pick<Game, 'music' | 'sound'>,
                             toggle: (name: 'music' | 'sound') => void, restart: () => void) {
    const { p, hit } = dialog;
    const y = frame(dialog, '设置', 636);
    const option = (name: 'music' | 'sound', dy: number) => {
        p.text(name === 'music' ? '背景音乐' : '游戏音效', 238, y + dy, 29, ink);
        button(p, hit, settings[name] ? '开启' : '关闭', 420, y + dy - 33, 171, 64,
            () => toggle(name), settings[name]);
    };
    option('music', 188);
    option('sound', 295);
    p.text('进度自动保存在本机', 375, y + 402, 25, green);
    p.text('离线时工人照常送货，缺料或满仓时暂停生产', 375, y + 447, 23, ink);
    p.box(144, y + 498, 462, 75, 22, '#ffdfc7');
    p.text('删档重开', 375, y + 536, 26, '#a0392c');
    hit(144, y + 498, 462, 75, restart);
}

export function confirmRestart(dialog: Dialog, completed: number, total: number, confirm: () => void) {
    const { p, hit, close } = dialog;
    const y = frame(dialog, '确认删档重开？', 500);
    p.text('已完成 ' + completed + ' / ' + total + ' 单', 375, y + 157, 28, green);
    p.text('将清空棋盘、订单、工厂、农庄进度和全部资源', 375, y + 223, 24, ink);
    p.text('删除后无法恢复，音乐和音效设置会保留', 375, y + 277, 25, '#a0392c');
    button(p, hit, '取消', 116, y + 360, 236, 74, close);
    button(p, hit, '确认重开', 392, y + 360, 236, 74, confirm, true, 26, 'danger');
}

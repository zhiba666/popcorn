import { crops } from '../Config';
import { applyDebugAction, debugTimes, type DebugAction } from '../DebugActions';
import { numberText, type Paint } from '../Paint';
import type { Play } from '../Play';
import { action, button, cream, divider, green, ink, type Hit } from '../Ui';
import { coinX, H, headerY, W, type Viewport } from '../Viewport';
import { frame, type Dialog } from './Dialog';

type Resource = 'coins' | 'supplies';
type Area = { x: number; y: number; w: number; h: number; run(): void };
const contains = (a: Area, x: number, y: number) =>
    x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

// One overlay for all three screens. Use the plain stage: the farm can open
// before any of the shop's dialog textures have been downloaded.
export class DebugPanel {
    opened = false;
    private areas: Area[] = [];
    private pressed?: Area;
    private crop: number | 'all' = 'all';
    private editor?: { resource: Resource; digits?: string };
    private message = '';

    constructor(private readonly play: Play, private readonly viewport: Viewport) {}

    get capturing() { return this.opened || !!this.pressed; }

    private readonly hit: Hit = (x, y, w, h, run) => {
        this.areas.push({ x, y, w, h, run });
    };

    private localY(v: number) {
        const extra = this.viewport.extra;
        return v * (H + extra) / H - (this.opened ? extra / 2 : 0);
    }

    down(x: number, v: number) {
        const y = this.localY(v);
        this.pressed = this.areas.find(a => contains(a, x, y));
        return this.capturing;
    }

    move(x: number, v: number) {
        if (this.pressed && !contains(this.pressed, x, this.localY(v))) this.cancel();
    }

    up(x: number, v: number) {
        const a = this.pressed;
        this.cancel();
        if (!a || !contains(a, x, this.localY(v))) return;
        this.areas = [];
        this.play.sound('click');
        a.run();
        this.play.dirty = true;
    }

    cancel() { this.pressed = undefined; }

    close() {
        this.cancel();
        this.areas = [];
        this.editor = undefined;
        this.opened = false;
        this.message = '';
        this.play.dirty = true;
    }

    private apply(change: DebugAction) {
        this.message = applyDebugAction(this.play.game, change);
        if (change.kind !== 'coins') {
            // Cached arrival times and tracked packages refer to the old production queues.
            this.play.floor.leave();
            if (change.kind === 'time') this.play.packing.clear();
        }
        this.play.persist();
    }

    private adjust(resource: Resource, amount: number) {
        this.editor = undefined;
        this.apply(resource === 'coins' ? { kind: resource, amount } : { kind: resource, crop: this.crop, amount });
    }

    render(p: Paint, showEntry: boolean) {
        this.areas = [];
        const { extra, menuRow } = this.viewport;
        if (!this.opened) {
            if (!showEntry) return;
            const y = headerY + 16;
            p.box(coinX - 32, y - 14, 64, 29, 12, '#124b44');
            p.text('调试', coinX, y, 21, cream);
            const top = menuRow?.hitTop ?? 2;
            this.hit(coinX - 38, top, 76, 86 - top, () => { this.opened = true; });
            return;
        }
        const bleed = menuRow?.bleed ?? 0;
        p.box(0, -bleed, W, H + extra + bleed, 0, '#281609ad');
        const draw = () => {
            const dialog = { p, hit: this.hit, close: () => this.close() };
            if (this.editor) this.drawEditor(dialog, this.editor);
            else this.drawMain(dialog);
        };
        if (extra && p.translated) p.translated(extra / 2, draw);
        else draw();
    }

    private resourceName(resource: Resource) {
        return resource === 'coins' ? '金币' : this.crop === 'all' ? '全部原料' : crops[this.crop];
    }

    private drawMain(dialog: Dialog) {
        const { p, hit } = dialog, g = this.play.game;
        const y = frame(dialog, '调试工具', 1040);
        const section = (dy: number, title: string, value: string) => {
            p.text(title, 93, y + dy, 29, ink, true, 'left');
            p.text(value, 657, y + dy, 26, green, true, 'right', 370);
        };
        const amounts = (resource: Resource, dy: number, steps: number[]) => {
            steps.forEach((n, i) => button(p, hit, '+' + (n >= 10000 ? n / 10000 + '万' : n),
                91 + 116 * i, y + dy, 104, 70, () => this.adjust(resource, n), true, 23));
            button(p, hit, '自定义', 439, y + dy, 104, 70, () => {
                this.editor = { resource, digits: '' };
            }, true, 23);
            button(p, hit, '清零', 555, y + dy, 104, 70, () => {
                this.editor = { resource };
            }, true, 23, 'danger');
        };

        section(145, '金币', numberText(g.coins));
        amounts('coins', 185, [1000, 10000, 100000]);
        divider(p, 93, y + 294, 564);
        section(340, '工厂原料', '已选 · ' + this.resourceName('supplies'));
        ['全部', ...crops].forEach((name, i) => {
            const crop = i === 0 ? 'all' : i - 1;
            const x = 91 + i % 4 * 145, top = y + 382 + Math.floor(i / 4) * 108;
            const selected = crop === this.crop;
            const amount = crop === 'all' ? crops.length + ' 种' : numberText(g.factory.state.supplies[crop]);
            p.box(x, top, 133, 96, 18, selected ? green : '#f5e6c7');
            p.text(name, x + 66, top + 28, 25, selected ? cream : ink);
            p.text(amount, x + 66, top + 67, 24, selected ? '#ffe38e' : green, true, 'center', 119);
            hit(x, top, 133, 96, () => { this.crop = crop; this.message = ''; });
        });
        amounts('supplies', 610, [10, 100, 1000]);
        divider(p, 93, y + 718, 564);
        section(764, '时间快进', '成品库存 ' + numberText(g.factory.totalStock) + ' 件');
        debugTimes.forEach(({ seconds, label }, i) => {
            const x = 91 + i * 145;
            action(p, label, x, y + 804, 133, 70, 'gold', 24);
            hit(x, y + 804, 133, 75, () => this.apply({ kind: 'time', seconds }));
        });
        p.box(91, y + 918, 568, 69, 23, '#f5e6c7');
        p.text(this.message || '调整会保存到当前进度 · 面板打开时暂停计时',
            375, y + 952, 23, this.message ? green : ink, true, 'center', 540);
    }

    private drawEditor(dialog: Dialog, edit: { resource: Resource; digits?: string }) {
        const { p, hit } = dialog, name = this.resourceName(edit.resource);
        const back = () => { this.editor = undefined; };
        const clear = edit.digits === undefined;
        const y = frame({ ...dialog, close: back }, clear ? '清零' + name + '？' : '增加' + name, clear ? 390 : 820);
        if (clear) {
            p.text(edit.resource === 'coins' ? '金币余额将变为 0' : '仅清空原料库存，在途货物仍会送达',
                375, y + 164, 26, ink);
        } else {
            p.box(120, y + 133, 510, 90, 20, '#f5e6c7');
            p.text(edit.digits ? '+' + numberText(Number(edit.digits)) : '输入增加数量',
                375, y + 178, 32, edit.digits ? green : ink);
            ['1', '2', '3', '4', '5', '6', '7', '8', '9', '重输', '0', '退格'].forEach((key, i) => {
                button(p, hit, key, 120 + i % 3 * 174, y + 253 + Math.floor(i / 3) * 99, 162, 81, () => {
                    const digits = edit.digits || '';
                    if (key === '重输') edit.digits = '';
                    else if (key === '退格') edit.digits = digits.slice(0, -1);
                    else if (digits.length < 9 && (digits || key !== '0')) edit.digits = digits + key;
                });
            });
        }
        const top = y + (clear ? 248 : 684);
        button(p, hit, '取消', 120, top, 246, 76, back);
        button(p, hit, clear ? '确认清零' : '确认增加', 384, top, 246, 76, () => {
            if (clear || edit.digits) this.adjust(edit.resource, Number(edit.digits || 0));
        }, clear || !!edit.digits, 26, clear ? 'danger' : undefined);
    }
}

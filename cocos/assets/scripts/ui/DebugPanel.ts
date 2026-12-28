import { crops, lastLaunchDay, productNames } from '../Config';
import { applyDebugAction, debugTimes, rawMaterials, type DebugAction } from '../DebugActions';
import { numberText, type Paint } from '../Paint';
import type { Preset } from '../Game';
import type { Play } from '../Play';
import { action, button, cream, divider, enamel, green, ink, paperSlip, type Hit } from '../Ui';
import { coinX, H, headerY, W, type Viewport } from '../Viewport';
import { frame, type Dialog } from './Dialog';

type Currency = 'coins' | 'cash' | 'genes';
type Resource = Currency | 'supplies';
type Area = { x: number; y: number; w: number; h: number; run(): void; control?: 'close' };
const contains = (a: Area, x: number, y: number) =>
    x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

const stages: [Preset, string][] = [['start', '第 1 天'], ['middle', '第 8 天'], ['late', '第 ' + lastLaunchDay + ' 天'], ['complete', '全解封']];
const title = { board: '棋盘调试', factory: '工厂调试', farm: '农庄调试' };

// Each page owns an instance. Use only the always-loaded controls here.
export class DebugPanel {
    opened = false;
    private areas: Area[] = [];
    private pressed?: Area;
    private crop: number | 'all' = 'all';
    private editor?: { resource: Resource; digits?: string };
    private message = '';
    private ticket = 0;
    private pending?: Preset;
    private currency: Currency = 'coins';

    constructor(private readonly play: Play, private readonly viewport: Viewport, private readonly relocate?: () => void) {}

    get capturing() { return this.opened || !!this.pressed; }

    private readonly hit: Hit = (x, y, w, h, run, control) => {
        this.areas.push({ x, y, w, h, run, control });
    };

    private localY(v: number) {
        const extra = this.viewport.extra;
        return v * (H + extra) / H - (this.opened ? extra / 2 : 0);
    }

    down(x: number, v: number) {
        const y = this.localY(v);
        this.pressed = this.areas.find(a => contains(a, x, y));
        if (this.pressed?.control === 'close') this.play.dirty = true;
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
        this.play.cue('touch');
        a.run();
        this.play.dirty = true;
    }

    cancel() {
        if (this.pressed?.control === 'close') this.play.dirty = true;
        this.pressed = undefined;
    }

    close() {
        this.cancel();
        this.areas = [];
        this.editor = undefined;
        this.pending = undefined;
        this.opened = false;
        this.message = '';
        this.play.dirty = true;
    }

    private apply(change: DebugAction) {
        this.message = applyDebugAction(this.play.game, change);
        if (change.kind !== 'coins' && change.kind !== 'cash') {
            // Cached arrival times and tracked packages refer to the old production queues.
            this.play.floor.panel = undefined;
            if (change.kind === 'time') this.play.packing.clear();
        }
        this.play.persist();
    }

    private adjust(resource: Resource, amount: number) {
        this.editor = undefined;
        this.apply(resource !== 'supplies' ? { kind: resource, amount } : { kind: resource, crop: this.crop, amount });
    }

    render(p: Paint, showEntry: boolean, fps?: string) {
        this.areas = [];
        const { extra, menuRow } = this.viewport;
        if (!this.opened) {
            if (!showEntry) return;
            // Dock to the upper trim, clear of guests' ears and the coin value.
            // A deep cutout only leaves room at the lower edge of the wallet.
            const safe = menuRow?.hitTop ?? 2, below = safe > 7;
            const height = below ? 20 : Math.min(25, 29 - safe);
            const y = below ? headerY + 23 : safe + height / 2;
            const width = fps ? 125 : 67;
            if (p.image) enamel(p, 'jade', 19 + width / 2, y, width, height);
            else p.box(19, y - height / 2, width, height, height / 2, '#124b44');
            p.text('调试', fps ? 49 : coinX, y, below ? 15 : 17, cream);
            if (fps) p.text(fps, 102, y, below ? 14 : 16, '#ffe198', true, 'center', 62);
            const top = below ? headerY + 5 : safe;
            const open = () => {
                this.currency = this.play.currentPage === 'farm' ? 'cash' : 'coins';
                this.opened = true;
            };
            const bottom = below ? 84 : 39;
            this.hit(coinX - 38, top, 76, bottom - top, open);
            if (fps) this.hit(coinX + 38, y - height / 2, 51, bottom - y + height / 2, open);
            return;
        }
        const bleed = menuRow?.bleed ?? 0;
        p.box(0, -bleed, W, H + extra + bleed, 0, '#281609ad');
        if (fps) {
            enamel(p, 'jade', 69, headerY, 98, 35);
            p.text(fps, 69, headerY, 19, cream, true, 'center', 82);
        }
        const draw = () => {
            const dialog = { p, hit: this.hit, close: () => this.close(), closePressed: this.pressed?.control === 'close' };
            if (this.pending) this.confirmPreset(dialog, this.pending);
            else if (this.editor) this.drawEditor(dialog, this.editor);
            else this.drawMain(dialog);
        };
        if (extra && p.translated) p.translated(extra / 2, draw);
        else draw();
    }

    private resourceName(resource: Resource) {
        return resource === 'coins' ? '金币' : resource === 'cash' ? '钞票' : resource === 'genes' ? '基因道具' : this.crop === 'all' ? '全部原料' : rawMaterials[this.crop];
    }

    private drawMain(dialog: Dialog) {
        const { p, hit } = dialog, g = this.play.game;
        const page = this.play.currentPage;
        const y = frame(dialog, title[page], 1200);
        const row = (labels: string[], dy: number, run: (index: number) => void, active = -1) => {
            const step = 580 / labels.length;
            labels.forEach((text, i) => {
                const x = 91 + i * step;
                action(p, text, x, y + dy, step - 12, 64, i === active ? 'mint' : 'gold', 23);
                hit(x, y + dy, step - 12, 64, () => run(i));
            });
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

        const currencies: Currency[] = ['coins', 'cash', 'genes'];
        row(currencies.map(k => this.resourceName(k) + ' ' + numberText(g[k])), 124, i => {
            this.currency = currencies[i];
        }, currencies.indexOf(this.currency));
        amounts(this.currency, 202, this.currency === 'coins' ? [1000, 10000, 100000] : [10000, 100000, 1000000]);
        divider(p, 93, y + 289, 564);
        p.text('原料', 93, y + 321, 26, ink, true, 'left');
        p.text('成品库存 ' + numberText(g.factory.totalStock) + ' 件', 657, y + 321, 24, green, true, 'right', 380);
        ['全部', ...rawMaterials].forEach((name, i) => {
            const crop = i === 0 ? 'all' : i - 1;
            const x = 91 + i % 5 * 116, top = y + 350 + Math.floor(i / 5) * 89;
            const selected = crop === this.crop;
            const amount = crop === 'all' ? rawMaterials.length + ' 种' : numberText(g.factory.state.supplies[crop]);
            if (selected && p.image) enamel(p, 'jade', x + 52.5, top + 40, 105, 80);
            else paperSlip(p, x, top, 105, 80, selected);
            p.text(name, x + 52, top + 23, 25, selected ? cream : ink);
            p.text(amount, x + 52, top + 56, 24, selected ? '#ffe38e' : green, true, 'center', 99);
            hit(x, top, 105, 80, () => { this.crop = crop; this.message = ''; });
        });
        amounts('supplies', 532, [10, 100, 1000]);
        if (page === 'board') {
            const list = g.current();
            this.ticket = list.length ? this.ticket % list.length : 0;
            const order = list[this.ticket];
            row(['成品 +32', order ? order.id : '已完成', '备齐订单'], 628, i => {
                if (!i) this.apply({ kind: 'refill' });
                else if (order && i === 1) this.ticket = (this.ticket + 1) % list.length;
                else if (order) this.apply({ kind: 'prepare', id: order.id });
            });
            if (order) p.image?.('uiNext', 431, y + 660, 29, 29);
        } else if (page === 'farm') {
            row(crops.slice(), 628, i => {
                if (!g.farm.jumpTo(i)) return;
                this.relocate?.();
                this.play.persist();
                this.close();
            });
        } else {
            row(['补齐原料', '成品 +32', '全部出库'], 628, i => {
                if (!i) this.apply({ kind: 'supplies', crop: 'all', amount: 1000 });
                else this.apply({ kind: i === 1 ? 'refill' : 'dispatch' });
            });
        }
        if (page === 'board') {
            const order = g.current()[this.ticket];
            if (order) {
                const goods = order.needs.map(n => productNames[n.product] + n.level);
                const rows = goods.length > 4 ? [goods.slice(0, 4), goods.slice(4)] : [goods];
                rows.forEach((items, i) => p.text(items.join('  '), 375,
                    y + 734 + (i - (rows.length - 1) / 2) * 30, 24, ink, true, 'center', 560));
            }
        } else if (page === 'factory') {
            const stock = g.factory.products.filter(w => w.open).map(w => w.stock);
            p.text('各线库存   ' + stock.join('   /   '), 375, y + 734, 25, ink, true, 'center', 560);
        } else {
            row(['补至 512', '各消耗 64'], 705, i =>
                this.apply({ kind: (['restock', 'consume'] as const)[i] }));
        }
        divider(p, 93, y + 785, 564);
        const rates = [1, 4, 16] as const;
        row(rates.map(rate => rate + '×'), 801, i => this.apply({ kind: 'speed', rate: rates[i] }), rates.indexOf(g.speed));
        row(debugTimes.map(t => t.label), 879, i => this.apply({ kind: 'time', seconds: debugTimes[i].seconds }));
        p.text('整局预设', 93, y + 978, 26, ink, true, 'left');
        row(stages.map(s => s[1]), 1007, i => { this.pending = stages[i][0]; });
        if (this.message) p.text(this.message, 375, y + 1124, 24, green, true, 'center', 555);
    }

    private confirmPreset(dialog: Dialog, mode: Preset) {
        const { p, hit } = dialog;
        const back = () => { this.pending = undefined; };
        const y = frame({ ...dialog, close: back }, '切换整局预设', 444);
        const name = stages.find(s => s[0] === mode)![1];
        p.text('当前进度将被「' + name + '」预设替换', 375, y + 190, 27, ink);
        button(p, hit, '取消', 113, y + 301, 244, 76, back);
        button(p, hit, '确认切换', 390, y + 301, 244, 76, () => {
            this.close();
            this.play.restart(mode);
        }, true, 26, 'danger');
    }

    private drawEditor(dialog: Dialog, edit: { resource: Resource; digits?: string }) {
        const { p, hit } = dialog, name = this.resourceName(edit.resource);
        const back = () => { this.editor = undefined; };
        const clear = edit.digits === undefined;
        const y = frame({ ...dialog, close: back }, clear ? '清零' + name + '？' : '增加' + name, clear ? 390 : 820);
        if (clear) {
            p.text(edit.resource !== 'supplies' ? name + '余额将变为 0' : '仅清空原料库存，在途货物仍会送达',
                375, y + 164, 26, ink);
        } else {
            paperSlip(p, 120, y + 133, 510, 90);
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

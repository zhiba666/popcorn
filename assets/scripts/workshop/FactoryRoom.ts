import { PRODUCTS } from './Factory';
import type { Factory, Product, Upgrade } from './Factory';
import { atStation, cargo, FactoryCamera, forUpgrade, installationAge, limit, same, screen, stations, workshopLayout } from './FactoryMap';
import type { Moment, Scenery, Target, View } from './FactoryMap';
import { drawPanel } from './FactoryPanel';
import type { Panel, PanelAction, PanelCommand } from './FactoryPanel';
import type { Game } from '../Game';
import type { PackingFeedback } from './PackingFeedback';
import { goodsArt, productTint } from '../Paint';
import type { Paint } from '../Paint';
import { cocoa, finish, ivory, leaf, meter } from '../Ui';
import { basicFloor } from './FactoryFloor';

type Hit = (x: number, y: number, w: number, h: number, run: () => void) => void;
type Controls = {
    hit: Hit;
    act: (panel: Panel, action: PanelAction) => void;
};

function nearby(view: View, x: number, y: number, pad = 24) {
    return x >= pad && x <= 750 - pad && y >= view.top + pad && y <= view.bottom - pad;
}

function deliveryFlag(p: Paint, x: number, y: number, text: string, color: string) {
    const w = 28 + text.length * 20, h = 35;
    if (x < w * .32 || x > 750 - w * .32) return;
    x = limit(x, w / 2 + 5, 745 - w / 2);
    const left = x - w / 2, top = y - h / 2;
    if (p.workshopArt) p.workshopArt(color === leaf ? 'build' : 'pin', x, y, w + 7, h + 8);
    else {
        p.box(left - 2, top, w + 5, h + 6, h / 2, '#4b200b66');
        p.box(left - 2, top - 2, w + 4, h + 6, h / 2, '#6c371c');
        p.box(left, top, w, h, h / 2, '#ffd988');
        p.box(left + 1, top + 2, w - 2, h - 2, h / 2, color);
        p.box(left + 9, top + 3, w - 18, h * .31, 6, '#fff5cd28');
    }
    p.text(text, x, y + .5, 21, ivory, true, 'center', w - 16);
}

// An arrival forecast simulates the real belts. Compute it once per empty
// bin, then count down against simulation time until stock or gearing changes.
class Arrivals {
    private source?: Factory;
    private due: (number | undefined)[] = [];

    clear() { this.due.length = 0; }

    seconds(f: Factory, id: Product, now: number) {
        if (this.source !== f) {
            this.source = f;
            this.clear();
        }
        const line = f.state.products[id];
        if (line.stock || !line.open) {
            this.due[id] = undefined;
            return;
        }
        let due = this.due[id];
        if (due === undefined || now >= due || due===Infinity && !f.shortage(id)) {
            const wait = f.nextArrival(id);
            this.due[id] = due = wait === null ? Infinity : now + wait;
        }
        return Number.isFinite(due) ? Math.max(1, Math.ceil(due - now)) : undefined;
    }
}

function stockBar(p: Paint, g: Game, y: number, packing: PackingFeedback, time: number, arrivals: Arrivals,
    select: (t: Target) => void, hit: Hit, changed?: Moment, selected?: Panel) {
    finish(p, 'rail', 0, y - 3, 750, 133, 0);
    for (const id of PRODUCTS) {
        const a = g.factory.info(id), x = 75 + id * 120;
        const inc = packing.deliveries[id];
        const focus = selected?.product === id && (selected.device === 'store' || selected.fromStock);
        const age = changed?.product === id ? time - changed.start : Infinity;
        const expanding = changed?.upgrade === 'capacity' && age < .85;
        const bounce = inc ? time - inc.start : age;
        const raised = bounce < .36 ? Math.sin(bounce * Math.PI / .36) * 5 : 0;
        const top = y + 10 - raised;
        const seconds = arrivals.seconds(g.factory, id, g.elapsed);
        if (focus || expanding) {
            p.box(x - 59, top - 4, 118, 118, 22, focus ? '#95ffec' : '#ffdc54');
        }
        const next = id === g.nextProduct;
        if (p.factorySurface) p.factorySurface(a.open ? 'stock' : next ? 'ready' : 'locked',
            x - 56, top, 112, 110, 18, productTint[id]);
        else finish(p, 'slot', x - 56, top, 112, 110, 18);
        if (a.open) {
            if (!p.factorySurface) {
                p.box(x - 53, top + 2, 106, 104, 16, '#fff7dd');
                p.box(x - 51, top + 6, 102, 99, 14, productTint[id]);
                p.box(x - 50, top + 54, 100, 49, 12, '#fff9e785');
            }
            goodsArt(p, id, a.rank, x, top + 33, a.rank >= 5 ? 57 : 61);
            if (a.full) {
                finish(p, 'gold', x - 52, top + 34, 38, 31, 10);
                p.text('满', x - 33, top + 49, 20, '#723a16');
            }
            const t = expanding ? 1 - (1 - age / .85) ** 3 : 1;
            const capacity = Math.round(a.capacity * (.5 + .5 * t));
            const label = !a.stock ? seconds ? '约' + seconds + '秒' : g.factory.shortage(id) ? '缺原料' : '补货中' : a.stock + '/' + capacity;
            p.text(label, x, top + 74, 25, a.stock ? cocoa : leaf, true, 'center', 100);
            if (a.full) {
                p.box(x - 44, top + 90, 88, 10, 5, '#bd7010');
                p.box(x - 42, top + 91, 84, 6, 3, '#ffd247');
            } else meter(p, x - 44, top + 90, 88, a.stock / capacity, 10);
            if (inc && age > 1) deliveryFlag(p, x, y - 21 - 20 * (time - inc.start), '+' + inc.count,
                inc.tracked ? '#bc5a17' : leaf);
        } else {
            if (next) {
                if (!p.factorySurface) p.box(x - 53, top + 3, 106, 103, 16, '#ffe2a0');
                goodsArt(p, id, 1, x - 6, top + 53, 58, .8);
                p.art('icons', g.upgradeBlock(id, 'repair') ? 8 : 1, x + 24, top + 57, 37);
            } else {
                if (!p.factorySurface) {
                    p.box(x - 52, top + 6, 104, 98, 14, '#c685444f');
                    p.box(x - 27, top + 31, 54, 48, 23, '#44220f52');
                }
                p.art('icons', 8, x, top + 55, 39, 39, .9);
            }
        }
        hit(x - 58, y, 116, 128, () => select({ product: id, device: a.open ? 'store' : 'repair' }));
    }
}

export class FactoryRoom {
    readonly camera = new FactoryCamera();
    private readonly arrivals = new Arrivals();
    private first?: Upgrade;
    private bottom = 1081;
    private mergerEntry?: { panel: Panel; x: number; y: number; until: number };
    panel?: Panel;
    changed?: Moment;

    leave() {
        this.panel = this.changed = undefined;
        this.mergerEntry = undefined;
        this.arrivals.clear();
    }

    // A shortcut can land directly over the paid upgrade on the new panel.
    // Suppress only a repeat at that point, leaving the rest immediately live.
    tap(x: number, y: number, time: number, run: () => void) {
        const before = this.panel, entry = this.mergerEntry;
        if (entry && before === entry.panel && time < entry.until && Math.hypot(x - entry.x, y - entry.y) < 24) return;
        run();
        if (this.panel !== before && this.panel?.device === 'merger')
            this.mergerEntry = { panel: this.panel, x, y, until: time + .28 };
    }

    enter(g: Game, bottom: number) {
        this.leave();
        this.bottom = bottom;
        this.camera.enter(g.factory);
    }

    focus(g: Game, target: Target, first?: Upgrade) {
        this.changed = undefined;
        this.first = first;
        this.panel = target;
        const station = stations(g.factory).find(s => same(s, target));
        if (station) this.camera.focus(station, this.bottom);
    }

    request(g: Game, id: Product, upgrade: Upgrade) {
        this.focus(g, forUpgrade(id, upgrade), upgrade);
    }

    purchased(change: Moment) {
        this.changed = change;
        this.arrivals.clear();
        this.panel = undefined;
    }

    private panelHit(g: Game, controls: Controls, panel: Panel) {
        const rank = g.factory.state.products[panel.product].rank;
        return (x: number, y: number, w: number, h: number, what: PanelCommand) =>
            controls.hit(x, y, w, h, () => {
                // A purchase closes its panel. A stale tap cannot buy the next grade.
                if (this.panel !== panel || what === 'stay') return;
                if (what === 'rank' && g.factory.state.products[panel.product].rank !== rank) return;
                if (what === 'dismiss') this.panel = undefined;
                else if (what === 'locateMachine') this.request(g, panel.product, 'speed');
                else if (what === 'locateMerger') this.request(g, panel.product, 'rank');
                else if (what === 'locate') {
                    if (g.nextProduct !== undefined) this.request(g, g.nextProduct, 'repair');
                }
                else controls.act(panel, what);
            });
    }

    draw(p: Paint, g: Game, time: number, bottom: number, packing: PackingFeedback, controls: Controls) {
        this.bottom = bottom;
        const { hit } = controls;
        const { camera, panel, changed } = this;
        camera.enter(g.factory, changed ? time - changed.start : Infinity);
        const view = camera.view(bottom);
        const f = g.factory, slots = stations(f), next = g.nextProduct;
        const room: Scenery = { view, factory: f, stations: slots, cargo: cargo(f, packing),
            target: panel, time, changed };
        const select = (s: Target, fromStock = false) => {
            this.changed = undefined;
            this.first = s.device === 'merger' && f.info(s.product).mergeJam ? 'merge' : undefined;
            if (s.device === 'repair' && next !== undefined && s.product !== next) {
                this.panel = { device: s.device, product: s.product, prerequisite: next, fromStock };
                return;
            }
            if (fromStock && s.device === 'repair') return this.request(g, s.product, 'repair');
            this.panel = { device: s.device, product: s.product, ...(fromStock && { fromStock }) };
        };
        hit(0, 94, 750, bottom - 94, () => { this.panel = undefined; });
        p.clip(0, 94, 750, bottom - 94, paint => {
            if (paint.workshop) paint.workshop(room);
            else basicFloor(paint, room);
            // Secondary packers, carts and warehouses open the same live panel as the main station.
            for (const t of workshopLayout(f).targets) {
                if (t.id < 6 || t.primary) continue;
                const [x, y] = screen(view, t.x, t.y - .4 * t.h);
                const w = Math.max(62, t.w * view.scale), h = Math.max(62, t.h * view.scale);
                hit(x - w / 2, y - h / 2, w, h, () => select({ product: 0, device: t.id === 6 ? 'pack' : 'store' }));
            }
            for (const station of slots) {
                if (installationAge(room, station) < 0) continue;
                const [x, y] = atStation(view, station);
                const w = Math.max(78, station.size * view.scale), h = Math.max(78, station.height * view.scale);
                const top = Math.max(94, y - h / 2), base = Math.min(bottom, y + h / 2 + 9);
                if (base > top) hit(x - w / 2, top, w, base - top, () => select(station));
                if (station.device === 'merger' && nearby(view, x, y, -station.size * view.scale) &&
                    f.info(station.product).packBlocked) {
                    const left = x + 47 * view.scale, cy = y + (station.lift - 68) * view.scale;
                    paint.box(left - 14, cy - 14, 28, 28, 14, '#a53b1d');
                    for (const dx of [-7, 2]) paint.box(left + dx, cy - 7, 5, 14, 1, '#fffad7');
                }
            }
        });
        stockBar(p, g, bottom, packing, time, this.arrivals, t => select(t, true), hit, changed, panel);
        if (panel) {
            drawPanel(p, g, panel, view, slots, this.first, this.panelHit(g, controls, panel));
        }
        if (changed && !panel) this.stockFlight(p, room, changed);
    }

    private stockFlight(p: Paint, { time, factory, view, stations }: Scenery, change: Moment) {
        const { product, upgrade, stock, start } = change;
        if (!stock || (upgrade !== 'rank' && upgrade !== 'repair')) return;
        const t = (time - start - .42) / .96;
        if (t <= 0 || t >= 1) return;
        const device = upgrade === 'repair' ? 'machine' : change.device;
        const station = stations.find(s => s.product === product && s.device === device);
        if (!station) return;
        const [sx, sy] = atStation(view, station);
        if (!nearby(view, sx, sy, 10)) return;
        const k = t * t * (3 - 2 * t), size = 79 * Math.sin(Math.PI * t) ** .45;
        const px = sx + (75 + product * 120 - sx) * k;
        const py = sy + (view.bottom + 40 - sy) * k - Math.sin(Math.PI * t) * 105;
        p.box(px - size / 2, py - size / 2, size, size, size / 2, '#ffdf80ed');
        goodsArt(p, product, factory.info(product).rank, px, py, size);
    }
}

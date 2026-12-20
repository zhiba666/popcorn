import { productNames } from '../Config';
import { PRODUCTS, RAW_SLOTS } from './Factory';
import type { Factory, Product, Upgrade } from './Factory';
import { atStation, cargo, FactoryCamera, forUpgrade, installationAge, limit, same, screen, stations, workshopLayout } from './FactoryMap';
import { project } from './WorkshopLayout';
import type { Moment, Scenery, Target, View } from './FactoryMap';
import { drawPanel } from './FactoryPanel';
import type { Panel, PanelAction, PanelCommand } from './FactoryPanel';
import type { Game } from '../Game';
import type { PackingFeedback } from './PackingFeedback';
import { goodsArt, numberText, productInk, productTint } from '../Paint';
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

const flagWidth = (text: string, scale: number) => (28 + text.length * 20) * scale;
function flag(p: Paint, x: number, y: number, text: string, color: string, scale = 1) {
    const w = flagWidth(text, scale), h = 35 * scale;
    if (x < w * .32 || x > 750 - w * .32) return;
    x = limit(x, w / 2 + 5, 745 - w / 2);
    const left = x - w / 2, top = y - h / 2;
    if (p.workshopArt) p.workshopArt(color === leaf ? 'build' : color === '#235849' ? 'chosen' : 'pin', x, y, w + 7, h + 8);
    else if (p.factorySurface) p.factorySurface('plate', left - 2, top - 2, w + 4, h + 5, 9, color);
    else {
        p.box(left - 2, top, w + 5, h + 6, h / 2, '#4b200b66');
        p.box(left - 2, top - 2, w + 4, h + 6, h / 2, '#6c371c');
        p.box(left, top, w, h, h / 2, '#ffd988');
        p.box(left + 1, top + 2, w - 2, h - 2, h / 2, color);
        p.box(left + 9, top + 3, w - 18, h * .31, 6, '#fff5cd28');
    }
    p.text(text, x, y + .5, 21 * scale, ivory, true, 'center', w - 16);
    return { left, top, w, h };
}

function labels(p: Paint, room: Scenery, g: Game, hit: Hit, select: (t: Target) => void, warning?: Target) {
    const { factory: f, stations: slots, view, target, next, repairable } = room;
    const z = view.scale, textScale = limit(z * 1.32, 1, 1.23);
    const placed: PointRect[] = [];
    type PointRect = {left: number; top: number; w: number; h: number};
    for (const station of slots) {
        if (installationAge(room, station) < 0) continue;
        const { product: id, device, size } = station;
        const [x, y] = atStation(view, station);
        if (!nearby(view, x, y, -size * z)) continue;
        const foot = y + station.lift * z, info = f.info(id), name = productNames[id];
        const color = productInk[id];
        const under = foot + size * .21 * z + 20;
        const focus = same(station, target), alert = same(station, warning);
        const pin = (cx: number, cy: number, text: string, ink: string) => {
            const w = flagWidth(text, textScale), h = 35 * textScale;
            if (cy < view.top + 14 || cy > view.bottom - 9) return;
            const center = limit(cx, w / 2 + 5, 745 - w / 2);
            if (placed.some(b => Math.abs(b.left + b.w / 2 - center) < (w + b.w) / 2 + 5 &&
                Math.abs(b.top + b.h / 2 - cy) < (h + b.h) / 2 + 4)) return;
            const sign = flag(p, center, cy, text, ink, textScale);
            if (sign) {
                placed.push(sign);
                hit(sign.left - 5, sign.top - 7, sign.w + 10, sign.h + 14, () => select(station));
            }
        };
        if (device === 'repair') {
            if (id !== next) continue;
            const title = repairable ? '修复' + name : name + '待修复';
            const above = y - .6 * station.height * z - 22;
            pin(x, above > view.top + 16 ? above : under, title, repairable ? leaf : '#866146');
        } else if (device === 'machine') {
            const [px, py] = screen(view, ...project(station.u, station.v + 207));
            pin(px, py, name, focus ? '#235849' : color);
        } else if (device === 'merger') {
            const jam = info.mergeJam && (alert || info.rawWaiting >= RAW_SLOTS / 2);
            if (jam) pin(x, under, '积压 ' + info.rawWaiting, '#ae341b');
            else {
                // The brass grade plate belongs to the machine, even while the
                // chamber alternates between filling and merging.
                const w = 53 * textScale, h = 29 * textScale, cy = foot + 23 * z + 11;
                if (p.factorySurface)
                    p.factorySurface('plate', x - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 5, 9, color);
                else {
                    p.box(x - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 6, 9, '#65321d');
                    p.box(x - w / 2, cy - h / 2, w, h, 8, '#ffcf6a');
                    p.box(x - w / 2 + 2, cy - h / 2 + 2, w - 4, h - 4, 6, color);
                }
                p.text(info.rank + '级', x, cy, 20 * textScale, ivory);
                hit(x - w / 2 - 6, cy - h / 2 - 5, w + 12, h + 10, () => select(station));
            }
            if (info.packBlocked) {
                const left = x + 47 * z, cy = foot - 68 * z;
                p.box(left - 14, cy - 14, 28, 28, 14, '#a53b1d');
                for (const dx of [-7, 2]) p.box(left + dx, cy - 7, 5, 14, 1, '#fffad7');
            } else if (!focus && !g.upgradeBlock(id, 'rank')) {
                const left = x + 48 * z, cy = foot - 73 * z;
                p.box(left - 16, cy - 16, 32, 32, 16, '#724419');
                p.box(left - 14, cy - 14, 28, 28, 14, '#ffdb60');
                p.text('↑', left, cy - 1, 27, '#784615');
            }
        } else if (device === 'feed' || device === 'pack') {
            const { waiting } = f.sharedStatus(device);
            const jam = alert && waiting > 0;
            const caption = device === 'feed' ? (jam ? waiting + '台待料' : '农庄原料仓') :
                (jam ? waiting + '件待包' : '公共包装');
            const above = foot - size * .90 * z - 23 * textScale;
            pin(x, device === 'feed' ? Math.max(view.top + 22, above) : under, caption, jam ? '#ae341b' : '#235849');
        } else if (device === 'store') pin(x, under, '成品仓', '#235849');
    }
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
        const inc = packing.deliveries[id], name = productNames[id];
        const focus = selected?.product === id && (selected.device === 'store' || selected.fromStock);
        const age = changed?.product === id ? time - changed.start : Infinity;
        const expanding = changed?.upgrade === 'capacity' && age < .85;
        const bounce = inc ? time - inc.start : age;
        const raised = bounce < .36 ? Math.sin(bounce * Math.PI / .36) * 5 : 0;
        const top = y + 10 - raised;
        const seconds = arrivals.seconds(g.factory, id, time);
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
            if (inc && age > 1) flag(p, x, y - 21 - 20 * (time - inc.start), '+' + inc.count,
                inc.tracked ? '#bc5a17' : leaf);
        } else {
            if (next) {
                if (!p.factorySurface) finish(p, 'sun', x - 53, top + 3, 106, 103, 16);
                goodsArt(p, id, 1, x - 6, top + 35, 58, .8);
                p.art('icons', g.upgradeBlock(id, 'repair') ? 8 : 1, x + 24, top + 39, 37);
            } else {
                if (!p.factorySurface) {
                    p.box(x - 52, top + 6, 104, 98, 14, '#c685444f');
                    p.box(x - 27, top + 12, 54, 48, 23, '#44220f52');
                }
                p.art('icons', 8, x, top + 36, 39, 39, .9);
            }
            p.text(name, x, top + 79, 21, next ? '#653316' : '#ffdfa6', true, 'center', 98);
        }
        hit(x - 58, y, 116, 128, () => select({ product: id, device: a.open ? 'store' : 'repair' }));
    }
}

// The control is anchored to the map, never to moving goods. Sampling the
// projected bends keeps it off caramel's return belt on short screens.
function rockerPosition({ view, stations, factory }: Scenery) {
    const reserved: { y: number; r: number; weight: number }[] = [];
    function mark(x: number, y: number, r: number, weight: number) {
        if (Math.abs(x - 696) < r + 43) reserved.push({ y, r, weight });
    }
    for (const s of stations) {
        mark(...atStation(view, s), s.size * view.scale * .55 + 18, 12);
    }
    for (const lane of workshopLayout(factory).lines) {
        if (!('path' in lane)) continue;
        for (let d = 0; d < lane.path.length; d += 44) {
            const [u, v] = lane.path.at(d);
            mark(...screen(view, ...project(lane.s * u, lane.y + v)), view.scale * 40, 1);
        }
    }
    let best = view.bottom - 164, score = Infinity;
    for (let y = best; y >= view.top + 97; y -= 32) {
        let cost = 0;
        for (const item of reserved) cost += item.weight * Math.max(0, 96 + item.r - Math.abs(y - item.y));
        if (cost < score) { best = y; score = cost; }
        if (!cost) break;
    }
    return best;
}

export class FactoryRoom {
    readonly camera = new FactoryCamera();
    private readonly arrivals = new Arrivals();
    private first?: Upgrade;
    private clean = false;
    private bottom = 1081;
    panel?: Panel;
    changed?: Moment;
    private confirmAt = 0;
    private observed?: { factory: Factory; key: string; since: number };

    // Keep the actionable cue steady through a short handoff or a single
    // chamber cycle. Station counts and the selected panel always stay live.
    notice(factory: Factory, now: number) {
        const flow = factory.flow(), device = flow?.device;
        const key = !flow ? '' : device === 'feed' || device === 'pack' ? device : device + '/' + flow.product;
        const first = this.observed?.factory !== factory;
        if (first || !this.observed || this.observed.key !== key) {
            const blocked = device === 'pack' ?
                factory.sharedStatus('pack').waiting >= 6 || factory.state.products.some(w => w.merging?.left === 0) :
                flow && device === 'merger' && factory.info(flow.product).rawWaiting >= RAW_SLOTS / 2;
            this.observed = { factory, key, since: first && blocked ? -Infinity : now };
        }
        if (!flow || device === 'store') return flow;
        // A normal handoff can now outlast the old fixed notification delay.
        const delay = device === 'merger' ? Math.max(1, factory.info(flow.product).mergeSeconds + .15) :
            device === 'pack' || device === 'feed' ? Math.max(.9, 60 / factory.rate(0, device) + .15) : .45;
        if (now - this.observed.since >= delay) return flow;
        return null;
    }

    leave() {
        this.panel = this.changed = undefined;
        this.arrivals.clear();
    }

    enter(g: Game, bottom: number) {
        this.leave();
        this.bottom = bottom;
        this.clean = false;
        this.camera.enter(g.factory);
    }

    focus(g: Game, target: Target, first?: Upgrade) {
        this.changed = undefined;
        this.first = first;
        this.clean = false;
        this.panel = target;
        const station = stations(g.factory).find(s => same(s, target));
        if (station) this.camera.focus(station, this.bottom);
    }

    request(g: Game, id: Product, upgrade: Upgrade) {
        this.focus(g, forUpgrade(id, upgrade), upgrade);
    }

    confirm(panel: Panel, now: number) {
        this.panel = { ...panel, confirm: true };
        this.confirmAt = now + .28;
    }

    purchased(change: Moment) {
        this.changed = change;
        this.arrivals.clear();
        this.panel = undefined;
    }

    // Keep a new button from inheriting a second tap at an old price.
    private panelHit(g: Game, controls: Controls, panel: Panel, now: number) {
        return (x: number, y: number, w: number, h: number, what: PanelCommand) =>
            controls.hit(x, y, w, h, () => {
                if (this.panel !== panel || what === 'stay' || (what === 'confirm' && now < this.confirmAt)) return;
                if (what === 'dismiss') this.panel = undefined;
                else if (what === 'back') this.panel = { ...panel, confirm: false };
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
        const repairable = next !== undefined && !g.upgradeBlock(next, 'repair');
        const room: Scenery = { view, factory: f, stations: slots, cargo: cargo(f, packing),
            target: panel, time, next, repairable, changed };
        const flow = this.notice(f, time);
        const warning = flow && (flow.device === 'feed' || flow.device === 'pack') ?
            forUpgrade(0, flow.device) : flow?.device === 'merger' ? flow : undefined;
        const select = (s: Target, fromStock = false) => {
            this.changed = undefined;
            this.first = s.device === 'merger' && f.info(s.product).mergeJam ? 'merge' : undefined;
            if (s.device === 'repair' && next !== undefined && s.product !== next) {
                this.panel = { device: s.device, product: s.product, prerequisite: next, fromStock };
                return;
            }
            if (fromStock && s.device === 'repair') return this.request(g, s.product, 'repair');
            this.clean = false;
            this.panel = { device: s.device, product: s.product, ...(fromStock && { fromStock }) };
        };
        hit(0, 94, 750, bottom - 94, () => { this.panel = undefined; });
        p.clip(0, 94, 750, bottom - 94, paint => {
            if (paint.workshop) paint.workshop(room);
            else basicFloor(paint, room);
            if (this.clean) return;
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
            }
            labels(paint, room, g, hit, select, warning);
        });
        stockBar(p, g, bottom, packing, time, this.arrivals, t => select(t, true), hit, changed, panel);
        if (p.workshopArt) {
            const x = 565, y = 135;
            p.workshopArt('round', x, y, 68, 68);
            p.workshopArt(this.clean ? 'show' : 'hide', x, y - 1, 34, 34);
            hit(x - 38, y - 38, 76, 76, () => { this.clean = !this.clean; this.panel = undefined; });
        }
        if (!this.clean) this.toolbar(p, g, room, packing, hit, flow);
        if (panel) {
            drawPanel(p, g, panel, view, slots, this.first, this.panelHit(g, controls, panel, time));
        }
        if (changed && time - changed.start < 1.55 && !panel) {
            this.feedback(p, room, changed);
        }
    }

    private feedback(p: Paint, { time, factory, view, stations }: Scenery, change: Moment) {
        const { product, upgrade, detail } = change;
        const age = time - change.start, name = productNames[product], info = factory.info(product);
        const goods = upgrade === 'rank' || upgrade === 'repair';
        const text = upgrade === 'rank' ? info.rank === 3 ? '珍藏开启 · 前两件必掉材料' :
            name + '现在出货 ' + info.rank + ' 级' :
            upgrade === 'repair' ? name + '开工 · 现货 +' + change.stock :
            upgrade === 'capacity' ? '仓库扩容  ' + detail :
            (upgrade === 'speed' ? '加工' : upgrade === 'merge' ? '合成' :
                upgrade === 'pack' ? '包装' : '转运') + '提速  ' + detail;
        const w = Math.min(622, 106 + text.length * 23), x = (750 - w) / 2;
        const station = stations.find(s => s.product === product &&
            s.device === (upgrade === 'repair' ? 'machine' : change.device));
        const point = station && atStation(view, station);
        const top = point && point[1] > view.bottom - 225;
        const y = (top ? view.top + 56 : view.bottom - 63) + Math.max(0, 1 - age * 5) ** 2 * 26;
        if (p.factorySurface) p.factorySurface('plate', x, y - 34, w, 68, 23, '#175244');
        else {
            p.box(x, y - 32, w, 68, 34, '#533418');
            p.box(x + 3, y - 30, w - 6, 61, 31, '#ffe084');
            p.box(x + 6, y - 27, w - 12, 55, 28, '#175244');
        }
        if (goods) goodsArt(p, product, info.rank, x + 39, y, 66 + Math.sin(Math.min(1, age * 2) * Math.PI) * 18);
        else p.art('icons', 1, x + 39, y, 50);
        p.text(text, 400, y, 25, ivory, true, 'center', w - 96);
        // Showcase the real starter batch / converted grade, separately from
        // the simulated belt cargo and the packer's live +1 deliveries.
        if (goods && change.stock > 0 && point && nearby(view, point[0], point[1], 10)) {
            const t = limit((age - .42) / .96, 0, 1);
            if (t > 0 && t < 1) {
                const [sx, sy] = point;
                const k = t * t * (3 - 2 * t), size = 79 * Math.sin(Math.PI * t) ** .45;
                const px = sx + (75 + product * 120 - sx) * k;
                const py = sy + (view.bottom + 40 - sy) * k - Math.sin(Math.PI * t) * 105;
                p.box(px - size / 2, py - size / 2, size, size, size / 2, '#ffdf80ed');
                goodsArt(p, product, info.rank, px, py, size);
            }
        }
    }

    private toolbar(p: Paint, g: Game, room: Scenery, packing: PackingFeedback,
        hit: Hit, flow: ReturnType<Factory['flow']>) {
        const f = g.factory, { view, next, time, repairable } = room;
        const progress = packing.progress, promote = g.suggestedRank;
        let focus: Target | undefined, first: Upgrade | undefined, label = '';
        let style: 'progress' | 'alert' | 'build' | 'stock' = 'stock';
        if (progress) {
            style = 'progress';
            const raw = packing.rawProduct;
            first = raw === undefined ? 'pack' : 'merge';
            focus = forUpgrade(raw ?? 0, first);
            const prefix = raw === undefined ? '已疏通 ' : productNames[raw] + '已进料 ';
            label = progress.done === progress.total ? '原有积压已清' : prefix + progress.done + ' / ' + progress.total + ' 件';
        } else if (flow && (flow.device === 'pack' || flow.device === 'merger' || flow.device === 'feed')) {
            style = 'alert';
            first = flow.device === 'merger' ? 'merge' : flow.device;
            focus = forUpgrade(flow.product, first);
            label = flow.title + ' · ' + flow.detail;
        } else if (repairable && next !== undefined) {
            style = 'build';
            focus = { product: next, device: 'repair' };
            const cost = g.quote(next, 'repair').cost;
            label = '修复' + productNames[next] + '机 · ' + (cost ? numberText(cost) + ' 金币' : '免费');
        } else if (promote !== undefined) {
            style = 'build';
            first = 'rank';
            focus = forUpgrade(promote, first);
            label = productNames[promote] + '合成机可升阶';
        } else if (flow?.device === 'store' || flow && !f.info(flow.product).stock) {
            focus = { device: flow.device, product: flow.product };
            label = flow.title + ' · ' + flow.detail;
        } else if (f.state.products.every(w => !w.open || w.stock > 0)) {
            const product = PRODUCTS.find(p => f.info(p).full);
            if (product !== undefined) {
                focus = { product, device: 'store' };
                label = productNames[product] + '满仓 · 取货或扩容';
            }
        }
        if (label && focus) {
            const [color, accent, ink, icon] = {
                progress: ['#16715c', '#b1f8ce', ivory, '✓'],
                alert: ['#a83a20', '#ffda80', ivory, '!'],
                build: ['#ffdc83', '#904215', cocoa, '↑'],
                stock: ['#704126', '#ffe4a3', ivory, '•'],
            }[style];
            const w = Math.min(456, 116 + label.length * 25);
            if (p.factorySurface) {
                if (style === 'build') finish(p, 'gold', 16, 101, w, 68, 32);
                else p.factorySurface('plate', 16, 101, w, 68, 22, color);
            } else {
                p.box(16, 108, w, 65, 32, '#482d1742');
                p.box(16, 103, w, 64, 32, '#693a21');
                p.box(19, 106, w - 6, 58, 29, '#f4bd60');
                p.box(21, 108, w - 10, 54, 27, color);
                p.box(34, 110, w - 36, 18, 10, '#fff5d224');
            }
            p.box(28, 112, 46, 46, 23, accent);
            if (style === 'build' && first !== 'rank' || style === 'stock') p.art('icons', style === 'build' ? 1 : 13, 51, 134, 47);
            else p.text(icon, 51, 134, 32, style === 'build' ? ivory : color);
            p.text(label, 88, 135, 25, ink, true, 'left', w - 126);
            p.text('›', w - 13, 132, 41, accent);
            hit(10, 95, w + 10, 80, () => this.focus(g, focus, first));
        }
        // Put the zoom rocker in a clear section of the right margin. Do not
        // cover a socket after the player drags a machine to the edge.
        const mid = rockerPosition(room);
        const control = (x: number, y: number, w: number, h: number, r: number) => {
            finish(p, 'ledger', x + 2, y + 2, w - 4, h - 4, r - 2);
        };
        control(625, 105, 107, 60, 29);
        p.text('全景', 678, 135, 25, cocoa);
        hit(614, 95, 132, 82, () => {
            this.panel = undefined;
            this.camera.reset();
        });
        if (!p.workshopArt) control(661, mid - 81, 70, 162, 34);
        for (const sign of [1, -1]) {
            const y = mid - sign * 40;
            p.workshopArt?.('round', 696, y, 74, 74);
            p.text(sign > 0 ? '+' : '−', 696, y - 1, 41, cocoa);
            hit(651, y - 40, 90, 80, () => {
                if (this.changed && time - this.changed.start < .28) return;
                this.panel = undefined;
                this.camera.zoomAt(view.bottom, sign > 0 ? 1.25 : .8, [375, (view.top + view.bottom) / 2]);
            });
        }
    }
}

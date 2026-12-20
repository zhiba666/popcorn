import { customerCodes, customerNames, crops, productNames, productTitles } from '../Config';
import { machineGoal } from '../orders/OrderChoice';
import { displaySeconds, ingredients, startingStock } from './Factory';
import type { Device, Product, Upgrade } from './Factory';
import type { Game } from '../Game';
import { atStation, limit, same, workshopLayout } from './FactoryMap';
import { building, maxLevel, models, packArt, recipes } from './WorkshopLayout';
import type { Point, Station, Target, View } from './FactoryMap';
import { goodsArt, numberText, productInk, productTint, stationArt } from '../Paint';
import type { Paint } from '../Paint';
import { action, caramel, closeButton, cocoa, finish, ivory, leaf, meter } from '../Ui';

export type Panel = Target & { confirm?: boolean; prerequisite?: Product; fromStock?: boolean };
export type PanelAction = Upgrade | 'dismiss' | 'confirm' | 'back' | 'pickup' | 'seal' | 'orders' | 'board' | 'farm';
export type PanelCommand = PanelAction | 'stay' | 'locate' | 'locateMachine' | 'locateMerger';
type Click = (x: number, y: number, w: number, h: number, what: PanelCommand) => void;
const motor: Partial<Record<Device, Upgrade>> = {
    feed: 'feed', machine: 'speed', merger: 'merge', pack: 'pack', repair: 'repair', store: 'capacity'
};

function status(g: Game, { product: p, device }: Panel) {
    const f = g.factory, info = f.info(p), name = productNames[p], w = f.state.products[p];
    if (device === 'feed' || device === 'pack') {
        const { current, waiting } = f.sharedStatus(device), supply = device === 'feed';
        const detail = waiting ? waiting + (supply ? ' 台待料' : ' 件待包装') :
            current ? '正在' + (supply ? '供料' : '包装') + ' · ' + productNames[current.product] : '空闲';
        return { title: supply ? '农庄原料仓' : '公共包装机', detail, job: current };
    }
    if (device === 'repair') {
        const q = g.quote(p, 'repair');
        const goal = machineGoal(g);
        const todo = goal?.routes.filter(r => r.code && r.left) ?? [];
        const hint = todo.length === 1 ? customerNames[customerCodes.indexOf(todo[0].code)] + '还差 ' + todo[0].left + ' 单'
            : todo.length > 1 ? (goal?.any ? '任选一位顾客完成委托' : '还有两位顾客的委托') : '';
        return { title: '修复' + name + '机', detail: hint ||
            (q.funded ? '街坊已补贴 ' + numberText(q.funded) : '修复后自动开工') };
    }
    if (device === 'store') return { title: name + '仓库', detail:
        info.stock + ' / ' + info.capacity + ' 件  ·  ' + (info.full ? '已满仓' : info.rank + ' 级') };
    if (device === 'machine') return { title: productTitles[p], detail:
        info.phase + '  ·  ' + displaySeconds(info.processSeconds) + ' 秒/件', job: w.cooking };
    if (info.mergeJam) return { title: name + '合成机', detail: info.rawWaiting + ' 件原料等待合成', job: w.merging };
    const detail = info.full ? '仓满停机' : info.packBlocked ? '等待包装' : w.merging ?
        '合成中  ·  ' + displaySeconds(info.mergeSeconds) + ' 秒/次' : '集料 ' + info.stored + ' / ' + info.required;
    return { title: name + '合成机', detail: detail + (info.rawWaiting ? '  ·  排队 ' + info.rawWaiting : ''), job: w.merging };
}

// Prefer the empty side of the selected line. Geometry (never live cargo)
// determines the card position, so a running machine can't move a button.
export function cardPosition(view: View, slots: Station[], panel: Panel, height: number) {
    const { product, device } = panel, width = 528;
    const socket = slots.find(s => same(s, panel));
    const onRail = panel.fromStock || !socket;
    const anchor: Point = onRail ? [75 + product * 120, view.bottom] : atStation(view, socket);
    const [cx, cy] = anchor;
    const gap = onRail ? 22 : (socket!.size * .56 * view.scale + 53);
    const min = view.top + 7, max = view.bottom - height - 22;
    const center = limit(cx - width / 2, 16, 734 - width);
    const positions = [cy - gap - height, cy + gap];
    const obstacles = slots.filter(s => !same(s, panel) && s.device !== 'repair').map(s => ({
        xy: atStation(view, s), r: s.size * view.scale * .5 + 12,
        weight: s.product === product || s.device === 'pack' || s.device === 'feed' ? 8 : 1,
    }));
    let best = { x: center, y: max, above: true, score: Infinity };
    for (const above of [true, false]) {
        if (onRail && !above) break;
        const ideal = positions[above ? 0 : 1];
        const near = limit(ideal, min, max);
        // The edge position leaves the neighbouring cooker visible when
        // there is a vacant bay or a strip of courtyard behind it.
        const edge = above ? Math.max(min, near - 175) : Math.min(max, near + 175);
        for (const y of onRail ? [near] : [near, edge]) {
            for (const x of [center, 16, 734 - width]) {
                if (Math.abs(x - center) > 153) continue;
                let score = Math.abs(near - ideal) * 100 + Math.abs(y - near) * .46 + Math.abs(x - center) * .22;
                if ((device === 'pack' || device === 'merger') && above || device === 'feed' && !above) score += 130;
                for (const { xy: [sx, sy], r, weight } of obstacles) {
                    const dx = Math.max(0, x - sx, sx - x - width), dy = Math.max(0, y - sy, sy - y - height);
                    score += weight * Math.max(0, r - Math.hypot(dx, dy));
                }
                if (score < best.score) best = { x, y, above, score };
            }
        }
    }
    return { ...best, width, tip: limit(cx, best.x + 36, best.x + width - 36) };
}

export function drawPanel(p: Paint, g: Game, panel: Panel, view: View, slots: Station[],
    first: Upgrade | undefined, click: Click) {
    const { product: id, device, confirm, prerequisite } = panel, f = g.factory, a = f.info(id);
    const store = device === 'store', locked = prerequisite !== undefined;
    // Freeze the requested action for the entire selection, even if the queue drains.
    const offers: Upgrade[] = device !== 'merger' ? [motor[device]!] :
        first === 'merge' ? ['merge', 'rank'] : ['rank', 'merge'];
    const design = device === 'machine' || device === 'pack' || store;
    const showModel = design && !!p.workshopArt;
    const extra = showModel ? 69 : 0;
    const height = (confirm ? 353 : locked ? 200 : device==='feed' ? 487 : store ? 299 : 122 + offers.length * 96) + extra;
    const model = device === 'pack' ? 6 : store ? 7 : id;
    const tier = workshopLayout(f).levels[model] || 1;
    const { x, y, width, tip, above } = cardPosition(view, slots, panel, height);
    const { title, detail, job } = status(g, panel);
    const shared = device === 'feed' || device === 'pack';
    const color = shared ? leaf : productInk[id];
    const sy = above ? y + height + 1 : y;
    p.box(x - 5, y + 6, width + 10, height + 11, 36, '#4d311b42');
    for (let i = 0; i < 7; ++i) p.box(tip - 16 + i * 2, sy + (above ? i : -i) * 3 - 3, 32 - i * 4, 9, 4, cocoa);
    finish(p, 'paper', x, y, width, height, 31);
    click(x - 6, y - 5, width + 12, height + 18, 'stay');
    closeButton(p, x + width - 46, y + 47);
    click(x + width - 90, y + 3, 88, 88, 'dismiss');
    p.box(x + 19, y + 13, 80, 80, 40, shared ? '#d0efd8' : productTint[id]);
    if (confirm && p.mergerPreview) p.mergerPreview(id, a.rank + 1, x + 59, y + 53, 82);
    else if (store || device === 'merger' || locked) goodsArt(p, id, a.rank, x + 59, y + 52, 76);
    else if (p.workshopArt && (device === 'machine' || device === 'repair')) {
        const [, , w, h] = recipes[id].frames[tier - 1], scale = 85 / Math.max(w, h);
        p.workshopArt(building(id, tier), x + 59, y + 52, w * scale, h * scale);
    } else if (p.workshopArt && device === 'pack') p.workshopArt(packArt(tier), x + 59, y + 52, 86, 86);
    else stationArt(p, shared ? device : id, x + 59, y + 52, 86);
    p.text(locked ? productNames[id] + '产线未开放' : confirm ? '升至 ' + (a.rank + 1) + ' 级？' : title,
        x + 115, y + 35, 30, color, true, 'left', 316);
    const subtitle = locked ? '需先修复' + productNames[prerequisite] + '机' :
        confirm ? productNames[id] + '合成机  ·  升阶后无法降级' : detail;
    p.text(subtitle, x + 115, y + 73, 23, !confirm && !locked && (a.mergeJam && device === 'merger' ||
        shared && f.sharedStatus(device).waiting >= 2) ? '#a63e24' : caramel, true, 'left', 318);
    if (locked) {
        action(p, '前往' + productNames[prerequisite] + '机  ›', x + 24, y + 109, width - 48, 66, 'mint', 26);
        click(x + 20, y + 101, width - 40, 85, 'locate');
        return;
    }
    if (job && !confirm) meter(p, x + 115, y + 93, 294, 1 - job.left / job.duration, 6);
    if (confirm) {
        const q = g.quote(id, 'rank');
        p.box(x + 19, y + 108, width - 38, 97, 20, productTint[id]);
        goodsArt(p, id, a.rank + 1, x + 75, y + 156, 89);
        p.text('每件用料 ' + ingredients(a.rank) + ' → ' + ingredients(a.rank + 1) + ' 份',
            x + 136, y + 137, 26, cocoa, true, 'left', 356);
        p.text('库存 ' + a.stock + ' → ' + Math.ceil(a.stock / 2) + ' 件  ·  棋盘保留',
            x + 136, y + 175, 23, cocoa, true, 'left', 355);
        p.text(g.rankBenefit(id), x + width / 2, y + 235, 24, leaf, true, 'center', width - 45);
        action(p, '返回', x + 22, y + 263, 142, 66, 'gold', 26);
        click(x + 14, y + 254, 156, 86, 'back');
        finish(p, 'mint', x + 181, y + 263, 325, 66, 26);
        p.art('icons', 0, x + 217, y + 296, 52);
        p.text(numberText(q.cost) + '  确认升阶', x + 369, y + 296, 26, ivory, true, 'center', 256);
        click(x + 176, y + 254, 336, 86, 'confirm');
        return;
    }
    if (showModel) {
        const description = (store ? '全厂 · ' : '') + models[model][tier - 1];
        p.text(description, x + 34, y + 124, 23, cocoa, true, 'left', 222);
        for (let i = 0; i < maxLevel; i++)
            p.workshopArt!(i < tier ? 'progress' : 'bar', x + 49 + i * 36, y + 151, 31, 13);
        if (device === 'pack') {
            p.text('全厂共用', x + 384, y + 135, 24, leaf);
        } else {
            const caption = store ? '定位产线  ›' : '出厂 ' + a.rank + ' 级  ›';
            action(p, caption, x + 269, y + 106, 230, 55, 'gold', 23);
            click(x + 265, y + 100, 242, 68, store ? 'locateMachine' : 'locateMerger');
        }
    }
    offers.forEach((kind, i) => {
        const top = y + 108 + extra + i * 96, q = g.quote(id, kind), reason = g.upgradeBlock(id, kind);
        const rank = kind === 'rank', repair = kind === 'repair';
        const label = rank ? '出厂等级' : store ? '仓库容量' : repair ? '投产现货' :
            kind === 'speed' ? '加工速度' : kind === 'merge' ? '合成速度' : kind === 'feed' ? '转运速度' : '包装速度';
        const max = rank ? a.rank + ' 级' : store ? a.capacity + ' 件' :
            kind === 'feed' || kind === 'pack' || kind === 'speed' || kind === 'merge'
                ? f.rate(id, kind) + (kind === 'merge' ? ' 次/分' : ' 件/分') : '';
        p.box(x + 15, top, width - 30, 89, 20, i ? '#f5e6ca' : rank ? productTint[id] : '#ffe9b7');
        p.text(label, x + 33, top + 24, 21, caramel, true, 'left');
        p.text(q.max ? max : repair ? startingStock + ' 件' : q.detail, x + 33, top + 59, 26,
            cocoa, true, 'left', 218);
        const left = x + 263;
        let what: PanelAction | 'stay' = kind;
        let caption = '';
        if (q.max) { caption = '已满级'; what = 'stay'; }
        else if (reason?.code === 'seal') { caption = '去解封  ›'; what = 'seal'; }
        else if (reason?.code === 'boardFull') { caption = '去腾一格  ›'; what = 'board'; }
        else if (reason?.code === 'orders' || reason?.code === 'celebration') {
            caption = reason.code === 'celebration' ? '庆典开启  ›' : id === 1 ? reason.message + '  ›' : '查看订单  ›';
            what = 'orders';
        } else if (reason) { caption = reason.message; what = 'stay'; }
        const short = reason?.code === 'coins';
        const tone = what === 'stay' ? 'disabled' : caption || i ? 'gold' : 'mint';
        const ink = tone === 'mint' ? '#fffdf4' : cocoa;
        finish(p, tone, left, top + 8, 243, 69, 25);
        if (!short && (caption || (repair && !q.cost))) {
            p.text(caption || '免费修复', left + 121, top + 43, 25, ink, true, 'center', 219);
        } else {
            const mid = top + (short ? 28 : 43);
            p.art('icons', 0, left + 32, mid - 1, short ? 37 : 46);
            p.text(numberText(q.cost), left + 108, mid,
                short ? 21 : 25, ink, true, 'center', 110);
            p.text(rank ? '升阶' : store ? '扩容' : repair ? '修复' : '提速', left + 201, mid, short ? 21 : 24, ink);
            if (short) p.text('还差 ' + numberText(q.cost - g.coins) + ' 金币',
                left + 121, top + 59, 21, '#903d23', true, 'center', 221);
        }
        click(left - 5, top, 252, 89, what);
    });
    if(device==='feed') {
        p.text('每份投料用 1 份玉米和 1 份对应原料',x+264,y+222,22,leaf);
        crops.forEach((crop,i)=>{
            const xx=x+36+i%4*121, yy=y+266+Math.floor(i/4)*67;
            p.art('harvest',72+i,xx+5,yy,54);
            p.text(crop,xx+32,yy-12,21,cocoa,true,'left');
            p.text(numberText(f.state.supplies[i]),xx+32,yy+14,21,
                f.state.supplies[i]?leaf:'#a33724',true,'left',69);
        });
        action(p,'农庄  ›',x+24,y+390,width-48,70,'mint',26);
        click(x+20,y+380,width-40,87,'farm');
    }
    if (store) {
        action(p, '去棋盘取货  ›', x + 22, y + extra + 207, width - 44, 67, 'gold', 26);
        click(x + 17, y + extra + 202, width - 34, 84, 'pickup');
    }
}

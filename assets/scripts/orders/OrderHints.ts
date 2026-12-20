import type { Game } from '../Game';
import { customerCodes, customerNames, productNames as names } from '../Config';
import { numberText } from '../Paint';
import type { MachineGoal } from './OrderChoice';
import { PRODUCTS } from '../workshop/Factory';
import type { Product } from '../workshop/Factory';
import type { OrderPlan } from './OrderPlan';

export function machineProgress(goal: MachineGoal) {
    if (goal.routes.some(r => r.left > 0)) {
        return goal.routes.map(({ code, left }) => {
            if (!code) return '交付任意一单';
            const name = customerNames[customerCodes.indexOf(code)];
            return name + (left ? '还差 ' + left + ' 单' : ' ✓');
        }).join(goal.any ? '  或  ' : '  ＋  ');
    }
    const todo = [];
    if (goal.missingGold) todo.push('还差 ' + numberText(goal.missingGold) + ' 金币');
    if (goal.needsSpace) todo.push('请腾出 1 格');
    return todo.length ? '订单已达成 · ' + todo.join(' · ') : '条件已达成，可去工厂修复';
}

export function arrivalHint(g: Game, product: Product) {
    const seconds = g.factory.nextArrival(product);
    if (seconds === null) return '工厂缺' + (g.factory.shortage(product) || '原料');
    return names[product] + '正在补货，约 ' + Math.ceil(seconds) + ' 秒入库';
}

export function restockHint(g: Game) {
    const f = g.factory, seconds = f.nextArrival();
    if(seconds===null){
        const p=PRODUCTS.find(id=>f.shortage(id));
        if (p !== undefined) return '工厂缺' + f.shortage(p);
    }
    const waiting = f.sharedStatus('pack').waiting;
    const phase = waiting ? '正在补货 · ' + waiting + ' 件待包装'
        : f.info(1).open ? '正在补货' : '正在补货 · ' + f.info(0).phase;
    return seconds === null ? phase : phase + ' · 下一件约 ' + Math.ceil(seconds) + ' 秒入库';
}

export function planHint(g: Game, plan: OrderPlan) {
    if (!plan.space) return '请先整理棋盘，腾出制作空间';
    const seal = plan.rows.find(r => r.seal && (r.stock || g.count(r.product, r.seal)));
    if (seal) return '用' + names[seal.product] + ' ' + seal.seal + ' 级商品解封同级锁格';
    const short = plan.rows.find(r => r.missing);
    if (short) {
        if (!short.stock) return arrivalHint(g, short.product as Product);
        const missing = plan.rows.reduce((n, r) => n + (r.product === short.product ? r.missing : 0), 0);
        return names[short.product] + '还缺 ' + missing + ' 件';
    }
    return plan.state === '已齐货' ? '交付会扣除棋盘上的对应商品' : '原料充足，按需求合成即可';
}

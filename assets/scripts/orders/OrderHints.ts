import { customerCodes, customerNames } from '../Config';
import { numberText } from '../Paint';
import type { MachineGoal } from './OrderChoice';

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

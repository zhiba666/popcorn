import { numberText } from '../Paint';
import type { MachineGoal } from './OrderChoice';

export function machineProgress(goal: MachineGoal) {
    const todo = [];
    if (goal.missingCash) todo.push('还差 ' + numberText(goal.missingCash) + ' 钞票');
    if (goal.needsSpace) todo.push('棋盘已满');
    return todo.length ? todo.join(' · ') : '建设费用 ' + numberText(goal.cost) + ' 钞票';
}

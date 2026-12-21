import { productNames } from '../Config';
import type { Item } from '../Config';
import { goodsArt, type Paint } from '../Paint';
import { button, cream, type Hit } from '../Ui';

export function drawSelection(p: Paint, hit: Hit, item: Item | null, y: number, discard: () => void) {
    if (item?.kind !== 'goods') return;
    goodsArt(p, item.product, item.level, 71, y, 52);
    p.text(productNames[item.product] + '  ·  ' + item.level + ' 级', 223, y, 26, cream);
    button(p, hit, '丢弃', 367, y - 22, 145, 42, discard, true, 23, 'danger');
}

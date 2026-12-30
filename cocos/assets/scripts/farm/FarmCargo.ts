import { packet } from './FarmMachines';
import { produce, sprite, type Brush } from './FarmSprites';

// The pickup flight ends on the visible top layer, even while the basket swings.
export function cargoTop(x: number, y: number, size: number, layers: number, tilt: number) {
    const lift = size * (.31 + Math.max(0, layers - 1) * .235);
    return { x: x + Math.sin(tilt) * lift, y: y - Math.cos(tilt) * lift };
}

export function drawCargo(p: Brush, area: number, processed: boolean, x: number, y: number,
                          size: number, layers: number, tilt = 0) {
    sprite(p, 'rgBasket', x, y, size, size, 1, tilt);
    if (!layers) return;
    for (let i = 1; i <= layers; i++) {
        const pos = cargoTop(x, y, size, i, tilt);
        const offset = i === layers ? 0 : (i % 2 ? -.105 : .105) * size;
        (processed ? packet : produce)(p, area, pos.x + offset, pos.y, size * .78);
    }
    // Return the woven front lip to the foreground, tucking the first layer inside.
    const offset = size * 22 / 108;
    p.image('rgBasket', x - Math.sin(tilt) * offset, y + Math.cos(tilt) * offset,
        size, size * 64 / 108, 1, tilt, false, undefined, [0, 44, 108, 64]);
}

import type { Drawing } from './Decor';

// The three standing drawings share a foot line. In flight the wing positions
// change the bounding box, so pin the beak instead of the centre of the frame.
const shapes = [
    [64, 58, -5, -28], [57, 53, 5, -25.5], [64, 57, -5, -27.5],
    [64, 55, 0, -17], [64, 42, 0, -12], [64, 56, 0, -6],
];
const wings = [3, 4, 5, 4];

export function sparrow(p: Pick<Drawing, 'image'>, x: number, y: number, size: number,
                        frame: number, flip: boolean, angle = 0) {
    const [w, h, dx, dy] = shapes[frame], k = size / 64;
    const u = flip ? -dx : dx, c = Math.cos(angle), s = Math.sin(angle);
    p.image('sparrow' + frame, x + k * (u * c - dy * s), y + k * (u * s + dy * c),
        k * w, k * h, 1, angle, flip);
}

export function flap(t: number) {
    return wings[Math.floor(t * 19) % wings.length];
}

export function forage(time: number) {
    const t = time % 6.4, flip = t >= 3.2, phase = t % 3.2;
    const jump = Math.min(1, Math.max(0, (phase - .34) / .28));
    const arc = 4 * jump * (1 - jump);
    const peck = phase > .94 && phase < 1.12 || phase > 1.29 && phase < 1.46;
    const frame = peck ? 1 : phase > 2.31 && phase < 2.59 || arc > 0 ? 2 : 0;
    return { dx: (flip ? -1 : 1) * 28 * (jump - .5), lift: 13 * arc, frame, flip };
}

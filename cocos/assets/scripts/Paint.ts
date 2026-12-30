import { ingredients, maxGoodsLevel, productTitles } from './Config';
import type { Vibrate } from './engine/Vibration';
import type { GameCue } from './SoundDesign';
import { machineModel, riceCake, storeModel } from './workshop/WorkshopLayout';
import type { Point, Scenery } from './workshop/FactoryMap';

export type { Point };

// Popcorn grades are contiguous, followed by eight supplies in stock order.
export const ingredientStart = ingredients.length * maxGoodsLevel;

/** Design coordinates use a 750 x 1334 stage, origin top left. Images and text default to centered. */
export const atlas = {
    harvest: [10, 8],
    customers: [6, 3],
    riceCakes: [maxGoodsLevel, ingredients.length],
    dispensers: [ingredients.length + 1, 2],
    navigation: [3, 2],
    effects: [4, 2],
    warehouse: [3, 1],
    stockPlate: [1, 1],
    stockDigits: [10, 1],
    menuPopcorn: [maxGoodsLevel, ingredients.length],
    menuRice: [maxGoodsLevel, ingredients.length],
    menuDispensers: [ingredients.length, 2],
    menuChest: [3, 1],
    menuPlate: [1, 1],
    menuDigits: [10, 1],
    icons: [4, 2],
    shop: [1, 1],
    tiles: [4, 2],
};
export type Sheet = keyof typeof atlas;
export const fx = { glow: 0, star: 1, ice: 2, crumb: 3, knob: 4, mint: 5, rays: 6, cracks: 7 } as const;
// Butter, caramel, strawberry balls, nut bars, waffle cones, chocolate squares.
export const productInk = ['#aa3222', '#006c65', '#437028', '#ac2156', '#704092', '#703d24',
    '#297daa', '#b54f13', '#c92850', '#547931', '#b97115', '#623325'];
export const productTint = ['#ffe0cf', '#c4f1e7', '#dbefbd', '#ffd5e3', '#e9d8fd', '#efd6ba',
    '#d8f4ff', '#ffdd9f', '#ffd7e1', '#e0efad', '#fff0b2', '#f9ceae'];

export type Surface = 'paper' | 'gold' | 'mint' | 'berry' | 'disabled' | 'ledger' |
    'frame' | 'counter' | 'rail' | 'slot' | 'shadow';
export type ShopPart = 'ticket' | 'ribbon';

export interface Paint {
    // A value in [0, 1] moves the button face without moving its touch target.
    pressDepth?(x: number, y: number, w: number, h: number): number;
    image?(id: string, x: number, y: number, w: number, h: number, alpha?: number,
        angle?: number, flip?: boolean, slice?: [number, number, number], crop?: [number, number, number, number]): void;
    workshop?(scene: Scenery): void;
    workshopArt?(key: string, x: number, y: number, w: number, h: number, contain?: boolean): void;
    path?(points: Point[], color: string, width: number): void;
    mask?(points: Point[], draw: (p: Paint) => void): void;
    translated?(dy: number, draw: () => void): void;
    faded?(alpha: number, draw: () => void): void;
    // Optional material pass. Creator can draw the same controls using flat shapes.
    surface?(kind: Surface, x: number, y: number, w: number, h: number, r: number): void;
    factorySurface?(kind: Surface, x: number, y: number, w: number, h: number, r: number): void;
    shop?(kind: ShopPart, x: number, y: number, w: number, h: number): void;
    box(x: number, y: number, w: number, h: number, r: number, color: string): void;
    art(sheet: Sheet, index: number, x: number, y: number, w: number, h?: number, opacity?: number): void;
    text(s: string, x: number, y: number, size: number, color: string, bold?: boolean, align?: 'left' | 'center' | 'right', maxWidth?: number): void;
    clip(x: number, y: number, w: number, h: number, draw: (p: Paint) => void): void;
}

export type OrderFood = (product: number, level: number, x: number, y: number, size: number, opacity: number, p: Paint) => void;
export const numberText = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// Reserve precise numbers for the balance tap when the host capsule leaves little room.
export function balanceText(n: number, width: number) {
    const full = numberText(n);
    if (n < 10000 || full.length * 11 <= width) return full;
    const unit = n >= 1e8 ? 1e8 : 1e4;
    return Math.floor(n / unit * 10) / 10 + (unit === 1e8 ? '亿' : '万');
}

export const customerFrames: readonly number[] = Array.from(
    { length: atlas.customers[0] * atlas.customers[1] }, (_, index) => index,
);

export function portrait(p: Paint, id: number, x: number, y: number, size: number, opacity = 1,
                         reaction?: 'blink' | 'cheer') {
    const frame = customerFrames[id];
    if (reaction && p.image) p.image(reaction + frame, x, y, size, size, opacity);
    else p.art('customers', frame, x, y, size, size, opacity);
}

export function machineArt(p: Paint, product: number, x: number, y: number, w: number, h = w) {
    p.art('dispensers', product, x, y, w, h);
}

export function goodsFrame(product: number, level: number) {
    return product * maxGoodsLevel + level - 1;
}

// Optical span in each 160 px master, in productTitles order. Measured from
// alpha coverage and silhouette bounds in board-art.test.ts, never on device.
const goodsSpan = [
    [91.1, 97.6, 104.4, 106.1, 106.6, 109.7, 113.2, 114.5, 117.4, 123.6, 125.9, 129.3],
    [90.9, 98.1, 103.5, 104.5, 104.9, 107.7, 111.3, 113.9, 114.5, 120.0, 120.3, 128.0],
    [90.6, 97.1, 98.0, 102.3, 104.2, 104.6, 108.3, 109.8, 111.6, 113.2, 117.4, 123.9],
    [100.8, 98.9, 100.8, 103.8, 110.0, 109.5, 111.0, 115.3, 116.6, 120.0, 127.1, 129.6],
    [96.5, 99.0, 103.7, 104.4, 108.9, 109.3, 111.6, 113.7, 117.0, 122.9, 126.0, 128.9],
    [90.1, 97.8, 101.6, 102.7, 103.9, 106.7, 110.3, 112.0, 117.1, 116.1, 126.4, 128.9],
    [89.7, 97.1, 100.5, 105.9, 107.8, 109.3, 114.6, 116.3, 119.3, 123.4, 126.1, 129.8],
    [89.3, 97.8, 100.4, 105.6, 106.1, 108.8, 111.8, 113.9, 116.8, 120.3, 122.2, 125.2],
    [89.9, 97.2, 100.5, 105.6, 107.5, 110.4, 114.1, 115.7, 118.8, 123.5, 124.4, 128.6],
    [89.9, 96.3, 97.0, 100.4, 101.7, 104.2, 108.7, 111.0, 113.9, 116.6, 120.1, 129.0],
    [89.3, 97.3, 99.9, 105.0, 106.2, 110.5, 114.1, 114.9, 117.3, 119.3, 121.5, 128.6],
    [89.4, 97.8, 97.6, 102.6, 102.8, 105.6, 108.9, 111.2, 114.3, 117.1, 122.2, 129.7],
];

// Use the same proportions in fixed slots, moving pieces and factory copies.
export const goodsScale = (product: number, level: number) =>
    (78 + 4 * (level - 1)) / goodsSpan[product][level - 1];

// Leave extra growth for the last two forms behind the customer portrait.
export const boardGoodsSize = (level: number) => 88 + (level - 1) * .1 + Math.max(0, level - 10) * 2.45;

// The two unflavoured factory machines follow all product-specific dispensers.
export function baseMachineArt(p: Paint, id: number, x: number, y: number, size: number, opacity = 1) {
    p.art('dispensers', productTitles.length + id, x, y, size, size, opacity);
}

export function goodsArt(p: Pick<Paint, 'art'>, product: number, level: number, x: number, y: number,
                         w: number, opacity = 1, h = w) {
    const scale = goodsScale(product, level);
    const sheet = product < ingredients.length ? 'harvest' : 'riceCakes';
    p.art(sheet, goodsFrame(product % ingredients.length, level), x, y, w * scale, h * scale, opacity);
}

// Factory product IDs start with the two base foods, followed by the board products.
export function factoryGoodsArt(p: Paint, id: number, level: number, x: number, y: number, size: number, opacity = 1) {
    if (id < 2) {
        if (p.workshopArt) return p.workshopArt(id ? 'plainRice' : 'plainPopcorn', x, y, size, size);
        return goodsArt(p, id ? ingredients.length : 0, id ? 1 : 3, x, y, size, opacity);
    }
    if (id >= 8 && p.workshopArt && opacity === 1 && level <= 6) {
        const width = size * goodsScale(id - 2, level);
        return p.workshopArt(riceCake(id - 8, level), x, y, width, width);
    }
    goodsArt(p, id - 2, level, x, y, size, opacity);
}

// Only the enamel pin is shared. Each tab must use the food artwork in
// its own loaded bundles, even when the other tab's textures were trimmed.
export function productPin(p: Paint, page: 'factory' | 'board', product: number, x: number, y: number,
                           size: number, angle = 0, opacity = 1) {
    if (!p.image || size <= 0 || opacity <= 0) return;
    p.image('uiBeacon', x, y, size, size * 1.22, opacity, angle);
    const px = x + Math.sin(angle) * size * .087, py = y - Math.cos(angle) * size * .087;
    if (page === 'factory') factoryGoodsArt(p, product + 2, 1, px, py, size * .84);
    else goodsArt(p, product, 1, px, py, size * .84, opacity);
}

export function supplyIcon(p: Paint, id: number, x: number, y: number, size: number) {
    if (id >= 8) return factoryGoodsArt(p, id - 8, 1, x, y, size);
    p.art('harvest', ingredientStart + id, x, y, size);
}

export function machineIcon(p: Paint, id: number, x: number, y: number, size: number, speed = 0) {
    if (p.workshopArt && (id === 18 || id === 19))
        return p.workshopArt(storeModel(id), x, y, size, size, true);
    if (p.workshopArt && id < 16)
        return p.workshopArt(machineModel(id, speed), x, y, size, size, true);
    if (p.workshopArt && (id === 16 || id === 17)) {
        p.workshopArt('spur', x, y, size * .82, size);
        return factoryGoodsArt(p, id - 16, 1, x, y, size * .74);
    }
    if (id < 2) return baseMachineArt(p, id, x, y, size);
    if (id < 14) return machineArt(p, id - 2, x, y, size);
    if (id === 18) p.art('navigation', 3, x, y, size);
    else p.art('icons', id === 19 ? 7 : 5, x, y, size);
}

export interface Host {
    save(data: string): void;
    sound(event: GameCue, variant?: number): void;
    effects?(enabled: boolean): void;
    music(enabled: boolean): void;
    vibrate?: Vibrate;
}

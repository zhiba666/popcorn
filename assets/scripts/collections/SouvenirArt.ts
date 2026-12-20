import type { Paint } from '../Paint';

// Each row of materials follows the same product order as the album.
export function souvenirArt(p: Pick<Paint, 'art'>, product: number, level: number,
                            x: number, y: number, size: number, opacity = 1): void {
    if (size <= 0) return;
    if (level < 5) p.art('materials', product * 4 + level - 1, x, y, size, size, opacity);
    else p.art('keepsakes', product * 3 + level - 5, x, y, size, size, opacity);
}

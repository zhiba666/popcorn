export const W = 750, H = 1334;
export interface SafeBounds { left: number; top: number; right: number; bottom: number }
export const headerY = 45, coinX = 55;

// All values below are in game coordinates. Only the scenery extends above y = 0.
interface MenuRow {
    bleed: number;
    settingsX: number;
    radius: number;
    hitTop: number;
}

function safeRect(width: number, height: number, bounds?: SafeBounds) {
    const left = Math.max(0, bounds?.left ?? 0), right = Math.min(width, bounds?.right ?? width);
    const top = Math.max(0, bounds?.top ?? 0), bottom = Math.min(height, bounds?.bottom ?? height);
    if (right > left && bottom > top) return {left, right, top, bottom};
    return {left: 0, right: width, top: 0, bottom: height};
}

// Both the visible game and its touch areas use the same safe rectangle.
// Input here is measured in Creator's centred SHOW_ALL coordinates.
export class Viewport {
    scale = 1;
    dx = 0;
    dy = 0;
    extra = 0;
    menuRow?: MenuRow;

    fit(width: number, height: number, bounds?: SafeBounds, menuBottom = 0): void {
        const base = Math.min(width / W, height / H);
        if (!(base > 0)) return;
        this.menuRow = undefined;
        const {left, right, top: safeTop, bottom} = safeRect(width, height, bounds);
        const top = menuBottom > safeTop && menuBottom < bottom ? menuBottom : safeTop;
        const w = (right-left)/base, h = (bottom-top)/base;
        this.extra = Math.round(Math.min(466, Math.max(0, h * W / w - H)));
        this.scale = Math.min(w / W, h / (H + this.extra));
        this.dx = (left + right - width) / (2 * base);
        this.dy = (height - top - bottom) / (2 * base);
    }

    fitDouyin(width: number, height: number, bounds?: SafeBounds, menu?: SafeBounds): void {
        const base = Math.min(width / W, height / H);
        if (!(base > 0)) return;
        const {left, right, top, bottom} = safeRect(width, height, bounds);
        const fullWidth = (right - left) / W;
        const safeScale = Math.min(fullWidth, (bottom - top) / H);
        const valid = menu && menu.left > left && menu.right > menu.left && menu.right <= width &&
            menu.top >= 0 && menu.bottom > menu.top && menu.bottom < bottom;
        const middle = valid ? (menu.top + menu.bottom) / 2 : top + headerY * safeScale;
        // Fit from the centre of the capsule to the bottom safe edge. Anchoring
        // the row also keeps it aligned on short phones where the board shrinks.
        let unit = Math.min(fullWidth, (bottom - middle) / (H - headerY));
        let origin = middle - headerY * unit;
        const menuLeft = valid ? (menu.left - (left + right - W * unit) / 2) / unit : W * .65;
        let settingsX = Math.min(W - 60, menuLeft - Math.max(48, 32 + 8 / unit));
        // A very large cutout or an unusually wide menu can leave no safe row.
        // In that case keep the controls below the obstruction.
        if (settingsX < 276 || middle - top < 24 * unit) {
            origin = Math.max(top, valid ? menu.bottom : top);
            unit = Math.min(fullWidth, (bottom - origin) / H);
            settingsX = W - 64;
        }
        this.extra = Math.max(0, Math.min(466, (bottom - origin) / unit - H));
        this.scale = unit / base;
        this.dx = (left + right - width) / (2 * base);
        this.dy = (height / 2 - origin - (H + this.extra) * unit / 2) / base;
        const hitTop = Math.max(2, (top - origin) / unit);
        this.menuRow = {
            bleed: Math.max(0, origin / unit), settingsX, hitTop,
            radius: Math.min(32, headerY - hitTop),
        };
    }

    point({x, y}: {x: number; y: number}) {
        return {
            x: (x - W/2 - this.dx) / this.scale + W/2,
            y: (y - H/2 - this.dy) / this.scale * H / (H + this.extra) + H/2,
        };
    }
}

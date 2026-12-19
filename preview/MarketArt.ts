import { trim } from './WorkshopTrim';

type Ctx = CanvasRenderingContext2D;

function fade(c: Ctx, y: number, h: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
    return g;
}

// Ambient layers shared by the shop and the workshop.
export function surface(c: Ctx, k: 'shadow' | 'shade' | 'sun' | 'counter',
                        x: number, y: number, w: number, h: number, r: number) {
    if (k === 'shadow' || k === 'shade') {
        c.save();
        c.translate(x + w / 2, y + h / 2);
        c.scale(w / 2, h / 2);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, k === 'shadow' ? '#602d138a' : '#421806bb');
        g.addColorStop(1, '#62260600');
        c.fillStyle = g;
        c.fillRect(-1, -1, 2, 2);
        c.restore();
        return;
    }
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = k === 'sun' ? fade(c, y, h, '#fff6ce', '#ffcd70')
        : fade(c, y, h, '#a15429', '#804524', '#61331c', '#592918');
    c.fill();
    if (k === 'counter') {
        trim(c, x, y, w, h);
        // Quiet the shopfront behind the animal silhouettes.
        c.fillStyle = fade(c, y - 190, 190, '#63341d00', '#461c195b', '#34140dc9');
        c.fillRect(x, y - 190, w, 190);
    }
}

export function roundLedger(c: Ctx, x: number, y: number, w: number, h: number) {
    const rim = fade(c, y, h, '#fff8b6', '#f5aa30', '#944315', '#ffcb4d');
    c.beginPath();
    c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
    c.fillStyle = rim;
    c.fill();
    c.strokeStyle = '#803707';
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.ellipse(x + w / 2, y + h / 2, w / 2 - 5, h / 2 - 5, 0, 0, 2 * Math.PI);
    c.fillStyle = '#fff0bd';
    c.fill();
}

type Context = CanvasRenderingContext2D;

function finish(c: Context, y: number, h: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
}

// Hand-painted grain runs parallel to the shop counter. No random noise or
// per-frame changes in the static surfaces when trays or pieces animate.
export function grain(c: Context, x: number, y: number, w: number, h: number) {
    c.save();
    c.clip();
    for (let i = 0; i < Math.ceil(h / 10); ++i) {
        const py = y + i * 10, a = x - (i * 27 % 133);
        c.beginPath();
        c.moveTo(a, py);
        c.bezierCurveTo(a + 81, py + 12, a + 126, py - 9, a + 237, py);
        c.bezierCurveTo(a + 400, py + 11, a + 490, py - 11, a + w + 155, py);
        c.strokeStyle = i % 2 ? '#ffde8d17' : '#54230c21';
        c.lineWidth = i % 3 === 0 ? 3 : 1.5;
        c.stroke();
    }
    c.restore();
}

export function trim(c: Context, x: number, y: number, w: number, h: number) {
    grain(c, x, y, w, h);
    for (const edge of [y, y + h - 10]) {
        c.fillStyle = finish(c, edge, 10, '#5a2b14', '#ffdf96', '#ed9b3e', '#8b441d', '#502316');
        c.fillRect(x, edge, w, 10);
    }
    for (const edge of [x + 10, x + w - 10]) {
        const cy = y + h / 2;
        c.beginPath();
        c.arc(edge, cy, 5.5, 0, 2 * Math.PI);
        c.fillStyle = finish(c, cy - 6, 12, '#fff3ae', '#ffbb59', '#bc5d23');
        c.fill();
        c.strokeStyle = '#53260f';
        c.lineWidth = 2;
        c.stroke();
    }
}

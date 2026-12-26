import { fx } from '../../../assets/scripts/Paint';

export const effectSize = 128;

// Centre each sprite at the origin, with a clear gutter for bilinear filtering.
export function drawEffect(c: CanvasRenderingContext2D, frame: number) {
    const radial = (r: number, colors: string[], x = 0, y = 0) => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
        return g;
    };
    const disk = (r: number, color: string | CanvasGradient, x = 0, y = 0) => {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
    };
    const facet = (color: string, ...points: number[]) => {
        c.beginPath();
        for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
        c.closePath();
        c.fillStyle = color;
        c.fill();
    };
    switch (frame) {
        case fx.glow:
            return disk(61, radial(61, ['#ffffef', '#fff7c9', '#ffdd64da', '#ffb61e70', '#ffab1400']));
        case fx.star:
            disk(61, radial(61, ['#ffffff', '#ffec83eb', '#ffac242f', '#ffbe1400']));
            c.beginPath();
            c.moveTo(0, -58);
            for (const [x, y] of [[45, 0], [0, 58], [-45, 0], [0, -58]]) c.quadraticCurveTo(0, 0, x, y);
            c.lineWidth = 5;
            c.strokeStyle = '#ffb42b';
            c.stroke();
            c.fillStyle = '#ffffec';
            return c.fill();
        case fx.ice:
            facet('#308bb2', -55, -24, -15, -56, 53, -29, 35, 28, -19, 57);
            facet('#eaffff', -52, -23, -14, -53, 50, -27, 32, 26, -18, 53);
            facet('#97ddfb', -45, -18, 9, -23, 44, -26, -17, 46);
            facet('#53bae9', -17, 46, 44, -26, 30, 24);
            facet('#ffffff', -42, -26, -14, -48, 5, -42, -25, -25);
            return;
        case fx.crumb:
            disk(51, '#b9540b');
            disk(46, radial(72, ['#fffed0', '#ffdf67', '#f58805', '#bb5009'], -19, -18), 0, -2);
            return disk(11, '#fffce2', -16, -20);
        case fx.knob:
            disk(59, '#5e1c0a');
            disk(52, radial(81, ['#ffc198', '#ff5040', '#db160c', '#870c09'], -20, -24));
            disk(39, radial(39, ['#ffb6738c', '#ff412000']), 5, 16);
            c.rotate(-.6);
            c.fillStyle = '#fff9e4';
            c.beginPath();
            c.ellipse(-2, -31, 18, 10, 0, 0, Math.PI * 2);
            return c.fill();
        case fx.mint:
            return disk(61, radial(61, ['#cbffd500', '#82ffb138', '#42dc9cb5', '#f4ffd8', '#51f5b400']));
        case fx.rays:
            c.fillStyle = radial(61, ['#ff950000', '#fff4a5', '#fffceaef', '#ffd75900']);
            for (let i = 0; i < 16; i++) {
                c.beginPath();
                c.moveTo(0, -15);
                const w = i % 2 ? 4 : 7, h = i % 2 ? 49 : 61;
                c.lineTo(-w, -h);
                c.lineTo(w, -h);
                c.fill();
                c.rotate(Math.PI / 8);
            }
            return;
        case fx.cracks:
            for (let i = 0; i < 7; i++) {
                const dx = i % 2 ? 9 : -6;
                facet('#498fbedb', 0, 0, dx, -33, dx - 6, -30, dx + 4, -56, dx + 1, -36, dx + 6, -38);
                facet('#f6ffff', -3, 0, dx - 3, -30, dx - 10, -27, dx + 4, -56, dx - 4, -32, dx + 3, -33);
                c.rotate(Math.PI * 2 / 7);
            }
            return;
    }
}

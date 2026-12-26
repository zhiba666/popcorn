// Bake the edge lighting at twice the cell pitch. The runtime needs one quad per cell.
export const tileSize = 184;
type Context = CanvasRenderingContext2D;

function edge(c: Context, inset: number, width: number, colors: string[]) {
    const g = c.createLinearGradient(38, 0, 111, tileSize);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    c.beginPath();
    c.roundRect(inset, inset, tileSize - 2 * inset, tileSize - 2 * inset, 34 - inset);
    c.strokeStyle = g;
    c.lineWidth = width;
    c.stroke();
}

function glint(c: Context, x: number, y: number, r: number) {
    c.beginPath();
    c.moveTo(x, y - r);
    for (const [u, v] of [[.7, 0], [0, 1], [-.7, 0], [0, -1]])
        c.quadraticCurveTo(x, y, x + u * r, y + v * r);
    c.fillStyle = '#ffffffef';
    c.fill();
}

function velvet(c: Context, dark: boolean) {
    // Press a single popcorn kernel into the cloth. The two lips follow the
    // same light direction as the tray, inverted for a recessed impression.
    const depth = c.createRadialGradient(108, 114, 14, 92, 92, 99);
    depth.addColorStop(0, dark ? '#236662' : '#29716b');
    depth.addColorStop(.78, dark ? '#21615b' : '#246a64');
    depth.addColorStop(1, '#124844');
    c.beginPath();
    c.roundRect(3, 3, 178, 178, 31);
    c.fillStyle = depth;
    c.fill();
    edge(c, 5, 4, ['#0b403f', '#124440', '#54978a']);
    for (const [dy, ink] of [[3, '#72b4a38c'], [-3, '#092e2e9e'], [0, '#1a5652']] as const) {
        c.save();
        c.translate(92, 92 + dy);
        c.beginPath();
        c.moveTo(-21, -17);
        c.bezierCurveTo(-17, -44, 17, -44, 21, -17);
        c.bezierCurveTo(50, -14, 44, 22, 26, 22);
        c.bezierCurveTo(20, 41, 5, 33, 0, 26);
        c.bezierCurveTo(-9, 36, -22, 37, -26, 22);
        c.bezierCurveTo(-46, 19, -47, -12, -21, -17);
        c.fillStyle = ink;
        c.fill();
        c.restore();
    }
    for (const [x, y] of [[83, 99], [101, 99], [92, 90]]) {
        c.beginPath();
        c.arc(x, y, 7, 0, Math.PI * 2);
        c.fillStyle = '#30776d';
        c.fill();
    }
}

export function tileSurface(c: Context, index: number) {
    if (index === 2 || index === 3) return velvet(c, index === 3);
    const frost = index === 4 || index === 5, brass = index === 6;
    // Keep the painted grain and the brass rivets of the source sheet.
    edge(c, 5, 6, frost ? ['#f5ffff', '#86d9f2', '#327eac'] :
        brass ? ['#fff69b', '#e99419', '#9e5018'] : ['#fff7de', '#efba71', '#bf7233']);
    edge(c, 10, 4, frost ? ['#549bc6', '#82d3ee', '#eeffff'] :
        brass ? ['#ba621e', '#fda924', '#fff0a7'] : ['#b9703375', '#f3b45142', '#fff9dc']);
    c.beginPath();
    c.roundRect(11, 11, 162, 162, 23);
    c.clip();
    const light = c.createRadialGradient(111, 114, 32, 92, 92, 108);
    light.addColorStop(0, frost ? '#dcfeffac' : '#fff3c52e');
    light.addColorStop(.75, frost ? '#4abbff44' : '#ed952311');
    light.addColorStop(1, frost ? '#2472b970' : '#9c480844');
    c.fillStyle = light;
    c.fillRect(0, 0, tileSize, tileSize);
    if (frost || brass) {
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(142, 0);
        c.quadraticCurveTo(53, 51, 0, 141);
        c.fillStyle = frost ? '#ffffff58' : '#ffffc228';
        c.fill();
        if (frost) {
            glint(c, 30, 33, 17);
            glint(c, 49, 24, 7);
            glint(c, 157, 84, 10);
        }
    }
}

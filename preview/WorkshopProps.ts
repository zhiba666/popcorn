import { lanes, projected, ROW, surveyLayout, surveySpot, TURN } from '../assets/scripts/FactoryMap';
import type { Product } from '../assets/scripts/Factory';
import type { SourceArt } from './Art';
import type { Brush } from './WorkshopHardware';

const enum Prop { Plans, Grain, Lumber, Tools, Bush = 6, Cart, Flowers }

// Every prop uses a point on the floor, just like the machine sockets.
function contact(b: Brush, x: number, y: number, w: number, h: number) {
    b.place(x, y, () => {
        b.c.scale(w, h);
        const g = b.c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, '#5521089e');
        g.addColorStop(.5, '#55210852');
        g.addColorStop(1, '#55210800');
        b.c.fillStyle = g;
        b.c.fillRect(-1, -1, 2, 2);
    });
}

function prop(b: Brush, art: SourceArt, id: Prop, u: number, v: number, w: number, flip = false) {
    const img = art.kit[id], h = w * img.height / img.width;
    b.place(...projected(u, v), () => {
        contact(b, 5, -h * .065, w * .63, w * .17);
        if (flip) b.c.scale(-1, 1);
        b.c.drawImage(img, -w / 2, -h * .9, w, h);
    });
}

// Register the four brass corners of the illustrated terrace to map space.
// Its plank surface grows to fit the three rows. The mill and river retain
// their own aspect ratio. Draw this pass only when rebuilding the floor.
export function courtyard(b: Brush, art: SourceArt) {
    const { c, floor, grad, box } = b;
    const span = TURN + 85, height = ROW + 218;
    floor(0, () => {
        const sx = [0, 104, 914, 1024], sy = [0, 390, 1042, 1536];
        const dx = [-803, -span, span, 803], dy = [-1140, -height, height, 1280];
        c.fillStyle = grad(0, -1850, 0, 1900, ['#368276', '#88ad38', '#84b032', '#398d82']);
        c.fillRect(-1450, -1950, 2900, 3900);
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
            const w = sx[i + 1] - sx[i], h = sy[j + 1] - sy[j];
            c.drawImage(art.yard[0], sx[i], sy[j], w, h, dx[i] - 1, dy[j] - 1,
                dx[i + 1] - dx[i] + 2, dy[j + 1] - dy[j] + 2);
        }
        // Slightly mute the honey centre so moving cargo and price tags
        // keep their contrast. Keep the painted sun and edges exposed.
        box(-span + 22, -height + 23, 2 * span - 44, 2 * height - 46, 43,
            grad(-360, -590, 260, 610, ['#ffebba0d', '#fff0c249', '#fff4d33a', '#ffc67212']));
    });

    // Foliage continues beyond the painted area on tall screens and at
    // minimum zoom. Skip the outer clumps when the camera cannot see them.
    function hedge(u: number, v: number, w: number) {
        const [x, y] = projected(u, v);
        if (Math.abs(x) > 920 + w / 2 || y < -1680 || y > 1670 + w) return;
        const k = Math.sin(v * 4 + u);
        b.place(x, y, () => {
            if (k < 0) c.scale(-1, 1);
            c.drawImage(art.kit[Prop.Bush], -w / 2, -w * .5, w, w * .93);
        });
    }
    for (const side of [-1, 1]) {
        for (let v = -1730; v <= 1920; v += 157) {
            const offset = Math.sin(v * 2 + side);
            for (const d of [1235, 1050, 875])
                hedge(side * (d + 34 * offset), v + 70 * Math.cos(d + v), 315 + 69 * offset);
        }
        for (let u = -780; u <= 803; u += 173) {
            for (let i = 3; i >= 0; --i)
                hedge(u + 51 * Math.sin(i + u), side * ((side < 0 ? 1215 : 1350) + i * 174 +
                    28 * Math.sin(u)), 291 + 56 * Math.sin(u + i));
        }
    }
    prop(b, art, Prop.Flowers, -401, -610, 170);
    prop(b, art, Prop.Bush, -248, -619, 111, true);
    prop(b, art, Prop.Grain, -134, -608, 114);
    prop(b, art, Prop.Grain, 149, -621, 134, true);
    prop(b, art, Prop.Bush, 453, -610, 118);
    prop(b, art, Prop.Flowers, -581, -141, 140);
    prop(b, art, Prop.Bush, 586, -288, 104);
    prop(b, art, Prop.Bush, -585, 86, 105, true);
    prop(b, art, Prop.Flowers, 588, 169, 134, true);
    prop(b, art, Prop.Bush, -485, 690, 148);
    prop(b, art, Prop.Cart, -307, 736, 198, true);
    prop(b, art, Prop.Bush, -156, 699, 109, true);
    prop(b, art, Prop.Flowers, 345, 680, 161);
    prop(b, art, Prop.Bush, 467, 702, 109);
}

// Leave the mechanical drawing exposed. Tools rest on the outer paper edge.
export function survey(b: Brush, art: SourceArt, product: Product) {
    const { side } = lanes[product];
    const { u, v, width: w, angle } = surveyLayout(product);
    const sheet = art.plans[product - 2];
    b.floor(0, () => {
        const { c } = b;
        c.translate(u, v);
        c.rotate(angle);
        contact(b, 5, 11, w * .66, w * .43);
        c.globalAlpha = .87;
        const h = w * sheet.height / sheet.width;
        c.drawImage(sheet, -w / 2, -h / 2, w, h);
    });
    const main = [Prop.Plans, Prop.Lumber, Prop.Tools, Prop.Grain][product - 2];
    prop(b, art, main, ...surveySpot(product), 111, side > 0);
}

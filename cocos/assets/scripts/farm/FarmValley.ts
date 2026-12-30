import { layout } from './FarmMap';
import type { Field, Spot } from './Farm';
import type { Brush } from './FarmSprites';
import { mapBounds, mapPixels, mapTiles, plotFrames, renderArt } from './FarmRenders';
import { paddy } from './FarmPaddy';
export { paddyArt as valleyArt } from './FarmPaddy';

type Place = (id:string,x:number,y:number,width:number)=>void;
const rice=layout.fields[4];
const pond={x:230,y:rice.plot.top+77,width:389};
const wings = [0, 1, 2, 1];
// Map the padded atlas rectangles through one transform. Individual tile
// centres must never be rounded independently as the camera moves or zooms.
const ground = mapTiles.map(({id, left, top}) => {
    const [, , w, h] = renderArt[id].rect;
    const sx = mapBounds.width / mapPixels.width, sy = mapBounds.height / mapPixels.height;
    return {
        id, x: mapBounds.left + (left + w / 2) * sx, y: mapBounds.top + (top + h / 2) * sy,
        width: w * sx, height: h * sy,
    };
});

function butterfly(p: Brush, x: number, y: number, t: number) {
    const cycle = t * 1.23, lift = Math.sin(2.1*cycle);
    const dx = 48 * Math.sin(cycle), dy = 22 * Math.sin(2*cycle);
    const h = 26 + 8 * lift;
    const angle = Math.atan2(Math.cos(cycle)*48, -Math.cos(2*cycle)*44);
    p.image('farm32', x + dx, y + dy, 26, 11, .32);
    p.image('flutter' + wings[Math.floor(t * 16) % 4], x + dx, y + dy - h, 39, 32, 1, angle);
}

// The decorative pond is shallow enough to cross. Its outer stones stay dry.
export function pondDepth(spot: Spot) {
    const dx = (spot.x - pond.x) / 157, dy = (spot.y - pond.y - 12) / 96;
    return Math.min(1, Math.max(0, (1 - dx * dx - dy * dy) * 2.25));
}

function pondLife(p: Brush, x: number, y: number, t: number, visitor: Spot) {
    p.image('millPond', x, y, pond.width, pond.width * 332 / 442);
    const phase = t * .71, dive = t % 7.7;
    const dx = x - 20 + Math.sin(phase) * 55, dy = y + 20 + 12 * Math.sin(2*phase);
    const swimming = Math.cos(phase) > 0;
    // Submerge as the farmer wades past. Keep the wake running underneath.
    const distance = Math.hypot(visitor.x - pond.x - (dx - x), visitor.y - pond.y - (dy - y));
    const surface = Math.min(1, Math.max(0, (distance - 48) / 56));
    const frame = distance < 95 ? 3 : distance < 120 ? 2 : dive > 4.9 && dive < 5.96 ? (dive < 5.18 || dive > 5.79 ? 2 : 3)
        : dive % 3.51 > 3.33 ? 1 : 0;
    for (const offset of [0, .5]) {
        const age = (t * .93 + offset) % 1;
        const size = 42 + age * 61;
        p.image('pondRipple', dx - (swimming ? 15 : -15)*age, dy, size, size*.29, .8*Math.sin(Math.PI*age));
    }
    const bob = Math.sin(phase*6) * 1.8;
    // Submerge from the bottom up. Reuse a small set of crops across visits.
    const rows = frame === 3 ? Math.round(6 * surface) * 9 : frame === 2 ? 62 : 70;
    if (rows >= 18) {
        const h = rows * 54 / 78;
        p.image('swim' + frame, dx, dy + 2 + bob - h/2, 58, h, 1, 0, swimming,
            undefined, [0, 0, 84, rows]);
    }
    p.image('pondRipple', dx, dy, 74, 16, .83);
    // A dip and a resurfacing push separate wave fronts across the pond.
    const water = dive < 5.66 ? dive - 5.07 : dive - 5.77;
    if (surface === 1 && water > 0 && water < .49) {
        const u = water / .49, splash = Math.sin(Math.PI * u);
        p.image('pondSplash', dx, dy - 8, 48 + 63*u, 26 + 23*splash, 1 - u*u);
        for (const side of [-1, 1]) {
            p.image('dewDrop', dx + side * (20 + 41*u), dy - 7 - (34 + side*7)*splash,
                9, 14, 1-u*u, side*(u*2.6-1.2));
        }
    }
}

export function valley(p:Brush,ox:number,oy:number,w:number,h:number,bleed:number,
                       t:number,player:Spot,sceneReady:boolean) {
    // Switch the whole map in one frame. The world brush culls off-screen tiles.
    if (sceneReady) {
        for (const tile of ground) p.image(tile.id, ox + tile.x, oy + tile.y, tile.width, tile.height);
    } else {
        const {left, top, width, height} = mapBounds;
        p.image('rgLandPreview', ox + left + width/2, oy + top + height/2, width, height);
    }

    const inView=(x:number,y:number,rx:number,ry:number)=>
        x+ox>=-rx&&x+ox<=w+rx&&y+oy>=-bleed-ry&&y+oy<=h+ry;
    if(inView(pond.x,pond.y,pond.width/2,pond.width/2)) pondLife(p,pond.x+ox,pond.y+oy,t,player);
    if(inView(277,471,80,90)) butterfly(p,277+ox,471+oy,t);
    const orchard=layout.fields[7].plot;
    if(inView(orchard.x+80,orchard.top+orchard.height,80,90))
        butterfly(p,orchard.x+80+ox,orchard.top+orchard.height+oy,t+1.7);
}

export function plotGround(p:Brush,field:Field,ox:number,oy:number,place:Place,time:number,planted=field.open) {
    const {x,y,width,height,kind}=field.plot;
    const art=plotFrames[kind];
    const left=x-art.x, top=y-art.y;
    p.image(kind+(planted?'Bed':'Locked'),left+ox+art.width/2,top+oy+art.height/2,art.width,art.height);
    if(!planted) {
        if(field.canUnlock()) {
            const pulse=Math.max(0,Math.sin(time*3.5))**3;
            p.image('farm37',left+ox+art.glint[0],top+oy+art.glint[1],19+22*pulse,19+22*pulse,.4+.6*pulse,time);
        }
        return;
    }
    if(kind==='rice')paddy(p,x+ox,y+oy,width,height,time);
    // The far rail and the gate are baked into the bed. Depth-sort each
    // near rail with the player and workers without bridging the opening.
    for (const [i,[u,v,w,h]] of art.rails.entries()) {
        place(kind+(i?'RailR':'RailL'),left+u+w/2,top+v+h,w);
    }
}

// Clear the dormant plot away from its gate, using fixed, cacheable cuts.
export function revealPlot(p:Brush,field:Field,ox:number,oy:number,age:number) {
    const {x,y,width,height,kind}=field.plot;
    const dir=field.gate.y<y?1:-1;
    const art=plotFrames[kind], {width:w,height:h}=art;
    const left=x+ox-art.x, top=y+oy-art.y;
    for(let i=0;i<8;i++) {
        const t=Math.round(i*h/8), end=Math.round((i+1)*h/8);
        const alpha=Math.min(1,1-(age-(dir>0?i:7-i)*.065)/.34);
        if(alpha>0)p.image(kind+'Locked',left+w/2,top+(t+end)/2,w,end-t+.35,alpha,0,false,undefined,[0,t,w,end-t]);
    }
    const n=9;
    for(let j=0;j<n;j++) {
        const progress=(age-.44*j/(n-1))/.56;
        if(progress<=0||progress>=1)continue;
        const cx=x+ox+Math.sin(4*j)*width*.26;
        const cy=y+oy+dir*((j+.5)/n-.5)*height;
        const glow=Math.sin(progress*Math.PI),size=66*glow;
        p.image('farm44',cx,cy-44*progress,size*1.6,size*1.4,.67*glow);
        p.image('farm37',cx+dir*22,cy-86*progress,size,size,glow,progress*1.2);
    }
}

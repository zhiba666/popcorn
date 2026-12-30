import { cropSizes, farmArt, pivots } from './FarmData';
import { renderArt } from './FarmRenders';
import type { Drawing } from '../Decor';

export type Brush = Pick<Drawing, 'art' | 'image' | 'text' | 'path' | 'box'> & {
    labelOpacity?(x: number, width: number): number;
    reveal?(points: [number, number][], width: number, draw: (inside: Brush) => void): void;
};
export const shadow=32, spark=37;

export function produce(p:Brush,i:number,x:number,y:number,n:number,alpha=1) {
    p.art('harvest',72+i,x,y,n,n,alpha);
}

// Standing, swaying and falling plants use the same slot of a four-plant strip.
export function riceStrip(row:number,col:number,ripe:boolean) {
    const variant=((row*13)^(Math.floor(col/4)*7))%3;
    return (ripe?'riceRipe':'riceCut')+variant;
}

export const riceHeight=(ripe:boolean)=>ripe?55:17;

export function riceStalk(p:Brush,x:number,y:number,row:number,col:number,left:number,
                          angle:number,scale=1,alpha=1) {
    const sprout=left>0 && left<8;
    const id=sprout?'riceSprout'+((row+col)%2):riceStrip(row,col,!left)+'-'+(col%4);
    const h=(sprout?42:riceHeight(!left))*scale;
    // A sprite rotates around its centre. Follow the arc so the root stays in the ripple.
    p.image(id,x+Math.sin(angle)*h/2,y-Math.cos(angle)*h/2,50*scale,h,alpha,angle);
}

export function sprite(p:Brush,id:number|string,x:number,y:number,w:number,h=w,opacity=1,angle=0,flip=false) {
    p.image(typeof id==='number'?'farm'+id:id,x,y,w,h,opacity,angle,flip);
}

export function frameHeight(id:string,width:number) {
    const size=cropSizes[id];
    if(size)return width*size[1]/size[0];
    const rect=(farmArt[id] ?? renderArt[id]).rect;
    return width*rect[3]/rect[2];
}

// Buildings are positioned by their doors, plants by their roots, the rotor by its axle.
export function anchored(p:Brush,id:string,x:number,y:number,width:number,alpha=1,angle=0,flip=false) {
    const h=frameHeight(id,width), pivot=pivots[id];
    const dx=(.5-pivot[0])*width*(flip?-1:1),dy=(.5-pivot[1])*h;
    if(angle) {
        const c=Math.cos(angle),s=Math.sin(angle);
        p.image(id,x+dx*c-dy*s,y+dx*s+dy*c,width,h,alpha,angle,flip);
    }else p.image(id,x+dx,y+dy,width,h,alpha,0,flip);
}

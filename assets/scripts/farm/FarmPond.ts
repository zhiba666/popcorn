import type { SkinAtlas } from '../Decor';
import type { Brush } from './FarmSprites';

export const pondArt: SkinAtlas = {
    duckPond:   {page:'duck-pond',rect:[0,0,1152,768]},
    duckling0:  {page:'duck-pond',rect:[8,776,216,216]},
    duckling1:  {page:'duck-pond',rect:[232,776,216,216]},
    duckling2:  {page:'duck-pond',rect:[456,776,216,216]},
    pondRipple: {page:'duck-pond',rect:[680,776,378,134]},
    pondGlint:  {page:'duck-pond',rect:[680,926,222,56]},
};

const glints=[[-170,-121,92],[66,-69,51],[237,64,68],[-57,174,104]] as const;
// The nearer duck swims in front of the other two, clear of both lily beds.
const brood=[[-143,8,116,-.62],[146,18,95,.92],[0,113,102,.15]] as const;

export function pond(p:Brush,x:number,y:number,t:number,overview:boolean,flip=false) {
    // The grassy rim surrounds the 372 by 245 collision radii in FarmMap.
    p.image('duckPond',x,y-5,826,648,1,0,flip);
    const side=flip?-1:1, time=flip?t+4.8:t;
    if(!overview)for(const [dx,dy,w] of glints){
        const wave=Math.sin(time*1.6+dx);
        p.image('pondGlint',x+side*(dx+7*wave),y+dy,w+12*wave,w*.18,.35+.34*wave);
    }
    for(const [dx,dy,size,offset] of brood){
        const phase=time*.46+.7+offset;
        const u=x+side*(dx+67*Math.sin(phase));
        const v=y+dy+16*Math.cos(phase);
        const speed=side*Math.cos(phase);
        const bob=Math.sin(time*3.2+offset*5);
        const frame=Math.abs(speed)<.24?'duckling1':dx>0?'duckling2':'duckling0';
        if(!overview){
            const age=(time*.82+offset+1)%1;
            const wake=size*(1+age*.94);
            p.image('pondRipple',u-24*speed*age,v,wake,wake*.29,.54*(1-age));
            p.image('farm32',u,v,size*.92,size*.27,.48);
            p.image('pondRipple',u,v+2,size*1.21,size*.34,.86);
        }
        p.image(frame,u,v-size*.42+2*bob,size,size,1,bob*.028,speed>0);
    }
}

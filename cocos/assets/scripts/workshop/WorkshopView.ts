import type { Drawing } from '../Decor';
import { forage, sparrow } from '../Sparrow';
import { goodsFrame, goodsScale } from '../Paint';
import { screen, storePlacement } from './FactoryMap';
import type { Scenery, Station, View } from './FactoryMap';
import { machinePixels, machinePoint, machineRigs } from './MachineRig';
import type { Point } from './WorkshopLayout';
import { clamp01, ease } from './WorkshopMotion';
import { beltAcross, beltHeight, beltPath, beltSurface, benchFrame, benchKey, benchTurn, bounds, cargoHeight, cargoPath, deluxeEquipment,
  depthScale, feedRamp, flavour, floorOutline, housingFlip, machineModel, projectFloor, riceCake,
  ringCenter, ringPoint, seriesOf, storeModel, sunRay } from './WorkshopLayout';

const tau = 2 * Math.PI;
const mix = (a:number,b:number,t:number) => a + (b-a)*t;
const outlines=bounds.map((_,stage)=>floorOutline(stage));
const beltTops=bounds.map((_,stage)=>[0,1].map(s=>beltSurface(beltPath(stage,s))));

function visible(view:View,x:number,y:number,w:number,h:number,angle=0) {
  let dx=w/2, dy=h/2;
  if(angle) {
    const a=Math.abs(Math.cos(angle)), b=Math.abs(Math.sin(angle));
    dx=(w*a+h*b)/2;
    dy=(h*a+w*b)/2;
  }
  return x+dx>0 && x-dx<750 && y+dy>view.top && y-dy<view.bottom;
}

class Layer {
  constructor(readonly paint: Drawing, readonly view: View) {}

  height(key: string, w: number) {
    const [, , a, b] = this.paint.entry('works/' + key).rect;
    return w * b / a;
  }

  image(key: string, x: number, y: number, w: number, h = this.height(key, w), angle = 0, flip = false, opacity = 1) {
    if (w <= 0 || h <= 0 || opacity <= 0) return;
    const [px, py] = screen(this.view, x, y);
    const width = w * this.view.scale, height = h * this.view.scale;
    if (!visible(this.view,px,py,width,height,angle)) return;
    this.paint.image('works/' + key, px, py, width, height, opacity, angle, flip);
  }

  layer(key: string, opacity = 1, parallax = 0) {
    const [x, y, w, h] = this.paint.entry('works/' + key).world!;
    const {dx,dy,scale,bottom}=this.view;
    // The garden sits below the factory slab. Anchor the drive to the front
    // step and damp the camera motion with distance into the orchard.
    const sx=(375-dx)/scale, sy=((bottom-10)/2-dy)/scale-550;
    if (key==='horizon') {
      // At a corner of a pinched-out view, stop the distant landscape at
      // its trim instead of letting a narrow strip of the clear colour show.
      const margin = (bottom-this.view.top)/2;
      const cy = (bottom+this.view.top)/2;
      const [u,v] = screen(this.view,x+sx*parallax,y+sy*parallax);
      const px = Math.max(751-w*scale/2,Math.min(w*scale/2-1,u));
      const py = Math.max(cy+margin+1-h*scale/2,Math.min(cy-margin-1+h*scale/2,v));
      this.paint.image('works/'+key,px,py,w*scale,h*scale,opacity);
    } else this.image(key, x+sx*parallax, y+sy*parallax, w, h, 0, false, opacity);
  }

}

function shadow(p: Layer, x: number, y: number, w: number) {
  p.image('shadow', x + 4, y, w * 1.32, w * .4);
}

function cast(p:Layer,key:string,x:number,y:number,w:number,h:number,lift=0,flip=false,strength=.44) {
  // This motor tier's silhouette falls in the direction of the window light.
  p.image((flip?'reverseCast-':'cast-')+key,x+sunRay.x*(h/2+lift),y+sunRay.y*(h/2+lift),
    w+sunRay.x*h,sunRay.y*h,0,false,strength);
}

function steam(p: Layer, x: number, y: number, phase: number, opacity=1) {
  const a = phase % 1, r = 13 + 31*a;
  p.image('puff',x+Math.sin(5*a)*9,y-a*54,r,r,-a*.35,false,.51*Math.sin(a*Math.PI)*opacity);
}

function food(p:Layer,id:number,rank:number,x:number,y:number,size:number) {
  const [px,py]=screen(p.view,x,y), width=size*p.view.scale*goodsScale(id-2,rank);
  if(!visible(p.view,px,py,width,width))return;
  if(seriesOf(id))p.paint.image('works/'+riceCake(flavour(id),rank),px,py,width,width);
  else p.paint.art('harvest',goodsFrame(flavour(id),rank),px,py,width);
}

function parcel(p:Layer, id:number, rank:number, x:number, y:number, size=51, lift=0) {
  p.image('shadow',x+1,y+size*.31,size*1.08,size*.47,0,false,1-lift/88);
  food(p,id,rank,x,y-lift,size);
}

// Mark every sixth slat. Keep its identity across pitch boundaries and
// shorten the metal bar in the same projection as the edges of the rubber.
function treads(p:Layer,path:ReturnType<typeof beltPath>,distance:number,alpha:number) {
  const {at,length}=path;
  const pitch=42;
  let index=-Math.floor(distance/pitch);
  for(let d=distance%pitch;d<length-15;d+=pitch,index++) {
    if(d<15)continue;
    const [x,y]=at(d);
    const [u,v]=beltAcross(path,d), span=Math.hypot(u,v);
    const marker=index%6===0;
    const fade=ease((Math.min(d,length-d)-15)/18);
    p.image(marker?'beltMarker':'beltRib',x,y,46*span,(marker?11:7)*.62/span,
      Math.atan2(v,u),false,(marker ? .93 : .76)*fade*alpha);
  }
}

// Anchors are measured on the complete painted roof, in texels. Draw the
// attachments under the very same mask as the last hall expansion.
function boiler(p: Layer, {motion, time}: Scenery) {
  const plate = p.paint.entry('works/ground3');
  const [x, y, w, h] = plate.world!, [, , cols, rows] = plate.rect;
  const sx = w / cols, sy = h / rows;
  const atX = (u: number) => x + (u - cols / 2) * sx;
  const atY = (v: number) => y + (v - rows / 2) * sy;
  const load = motion.boilerPressure, pulse = motion.steamPhase;
  const stack = (u: number, v: number, width: number, offset: number) => {
    const cx = atX(u), cy = atY(v - width * .12), size = width * sx;
    p.image('flueLip', cx, atY(v), size, size * .59);
    if (load < .01) return;
    const phase = (pulse + offset) % 1;
    const t = phase * Math.PI;
    const r = size * (.32 + phase * .78);
    const bend = phase * (41 + 18 * Math.sin(time * 1.4 + offset));
    p.image('puff', cx - bend, cy - size * phase, r, r, -.54 * phase, false,
      Math.sin(t) * (.47 + .43 * load) * Math.min(1, load * 4));
  };
  stack(263, 122, 47, .41);
  stack(313, 66, 66, 0);
  stack(364.5, 134, 45, .74);
  const cx = atX(969.5), cy = atY(157);
  const needle = -1.93 + 3.79 * load + .028 * Math.sin(tau * pulse * 2) * load;
  const length = 50 * sx;
  // The cap sits at 87 percent of this crop's height.
  const arm = length * .37;
  p.image('pressureDial', cx, cy, 122 * sx, 122 * sy);
  p.image('pressureHand', cx + Math.sin(needle) * arm, cy - Math.cos(needle) * arm,
    length * .29, length, needle);
  const jump = Math.sin(pulse * Math.PI) ** 8 * load;
  p.image('skyPop', atX(640), atY(109 - jump * 3), sx * (53 + 4 * jump), sy * (48 + 4 * jump),
    .075 * jump);
}

function hall(p:Layer, stage:number, layer:'ground'|'front', scene:Scenery) {
  const e=p.view.expansion, key=layer+stage;
  const install = (inside: Layer) => {
    inside.layer(key);
    if (stage === 3 && layer === 'ground') boiler(inside, scene);
  };
  if (!e) return install(p);
  // Uncover the added right wing first. Later halls open from the centre.
  // Both floor plates remain at their baked world scale throughout the move.
  const t=ease((e.progress-.06)/.76);
  if (t<1) p.layer(layer+e.from,1-ease((t-.42)/.58));
  if (t<=0) return;
  if (t>=1) return install(p);
  const [cx,,width]=p.paint.entry('works/ground'+stage).world!;
  const left=cx-width/2, right=cx+width/2;
  const a=stage===1 ? left : mix(cx,left,t);
  const b=mix(stage===1?left:cx,right,t);
  const [x]=screen(p.view,a,0),[end]=screen(p.view,b,0);
  p.paint.reveal([[x,94],[end,94],[end,p.view.bottom],[x,p.view.bottom]],0,
    inside=>install(new Layer(inside,p.view)));
  if(layer==='front')return;
  const intensity=Math.sin(Math.PI*t);
  for(const edge of (stage===1?[b]:[a,b])){
    p.image('warmth',edge,575,114,1970,0,false,.79*intensity);
    for(let i=0;i<5;i++) {
      const u=(i*.31+t*2)%1;
      p.image('spark',edge+18*Math.sin(i*4),65+i*250-65*u,
        (31+51*Math.sin(u*Math.PI))*intensity);
    }
  }
}

function rail(p:Layer,stage:number,s:number,alpha:number) {
  const key='track'+Math.max(0,stage-1)+(s ? 'Right' : '');
  const [x,y,w,h]=p.paint.entry('works/'+key).world!;
  p.image('cast-'+key,x+sunRay.x*beltHeight,y+sunRay.y*beltHeight,w,h,0,false,alpha*.66);
  p.image(key,x,y,w,h,0,false,alpha);
}

type Ramp = NonNullable<ReturnType<typeof feedRamp>>;

function chute(p:Layer, ramp:Ramp, opacity:number) {
  const {x,y,width,length,angle,lift}=ramp;
  if(ramp.receiver) {
    // The roller follows the 30° belt edge as the mouth telescopes.
    p.image('undercarriage',x,y+11,width*1.12,length+4,angle,false,opacity);
    p.image('slide',x,y,width,length+5,angle,false,opacity);
    p.image('receiver',...ramp.receiver,54,22,Math.PI/6,false,opacity);
    return;
  }
  const scale=width/74, trim=ramp.forward ? 11*scale : 0;
  p.image('undercarriage',x+Math.sin(angle)*trim,y+16*scale-Math.cos(angle)*trim,
    width,length-2*trim,angle,false,opacity);
  p.image(lift?'lift':'spur',x,y,width,length,angle,false,opacity);
}

function tracks(p:Layer, scene:Scenery, bodies:(Body|undefined)[]) {
  const {stage,lanes,open,units}=scene.factory.state, e=p.view.expansion;
  const butter=scene.motion.slideTier(2,units[2].speed), caramel=scene.motion.slideTier(3,units[3].speed);
  const pathsFor=(hall:number)=>[cargoPath(hall,0,butter,caramel),cargoPath(hall,1,butter,caramel)];
  const paths=pathsFor(stage), previousPaths=e && pathsFor(e.from);
  const blend=e?ease((e.progress-.25)/.5):1;
  const ramps: (Ramp|undefined)[]=[];
  const flights: (()=>void)[]=[];
  const front: (()=>void)[]=[];
  const transition=stage===3 ? e : undefined;
  const opacity=transition?ease((transition.progress-.68)/.32):1;
  for(const m of scene.stations) {
    const {id}=m;
    if(id<2||id>=14||m.pending||!open[16+seriesOf(id)])continue;
    const tier=bodies[id]!.displayed;
    const ramp=feedRamp(stage,id,tier,paths[seriesOf(id)]);
    ramps[id]=ramp;
    if(!ramp)continue;
    if(transition && previousPaths){
      const old=feedRamp(transition.from,id,tier,previousPaths[seriesOf(id)]);
      if(old)chute(p,old,1-ease(transition.progress/.28));
    }
    p.image('shadow',ramp.x+29,ramp.y+42,ramp.width*.96,ramp.length*1.35,ramp.angle,false,.74*opacity);
    if(!ramp.forward)chute(p,ramp,opacity);
  }
  // Paint all contact shadows first. Alternating their texture with the food
  // atlas breaks batching for every single parcel in a backed-up queue.
  const cargo: [number, number, number, number, number][]=[];
  const overRollers: typeof cargo=[];
  for(let s=0;s<2;s++) {
    if(!open[16+s]) continue;
    const path=paths[s];
    if(e && stage>1 && blend<1)rail(p,e.from,s,1-blend);
    rail(p,stage,s,stage===1?1:blend);
    if(blend>.5 || stage===1)treads(p,beltPath(stage,s),scene.beltTravel[s],stage===1?1:ease(blend*2-1));
    // A tall motor casts onto the rollers as well as the floor. At this
    // height the same silhouette lands closer to its source. Draw below
    // the cargo so food rising out of the shadow stays legible.
    if(!e) {
      const casters=bodies.filter((b):b is Body=>!!b && !b.pending && seriesOf(b.id)===s &&
        (b.id<2 || ramps[b.id]?.lift===false));
      if(casters.length)p.paint.reveal(beltTops[stage][s].map(pt=>screen(p.view,...pt)),0,inside=>{
        const bed=new Layer(inside,p.view);
        for(const b of casters)motorCast(bed,b,beltHeight);
      });
    }
    const lane=lanes[s];
    for(let i=0;i<lane.length;i++) {
      const item=lane[i];
      const port=path.ports[flavour(item.id)];
      let [gx,gy]=path.at(path.length-item.distance);
      if(previousPaths && blend<1){
        const old=previousPaths[s], previous=old.ports[flavour(item.id)];
        if(previous>=0){
          const [ox,oy]=old.at(old.length-item.distance*previous/port);
          gx=mix(ox,gx,blend);
          gy=mix(oy,gy,blend);
        }
      }
      const age=scene.packing.released(item,scene.time);
      const ramp=ramps[item.id];
      const travel=port-item.distance;
      // Bob over the joints by travelled distance: stopped parcels stay still.
      const entering=1-clamp01(item.distance/32);
      const bob=(1-entering)*(1-Math.cos(travel*tau/84))*1.5;
      const onRollers=path.slides && path.length-item.distance<=path.points[1].d;
      let size=(51-entering*15)*depthScale(gy);
      if(onRollers && !e) {
        // Diagonal lanes foreshorten the spacing of a full queue.
        for(let j=i-1;j<=i+1;j+=2) {
          if(!lane[j] || Math.abs(lane[j].distance-item.distance)>70)continue;
          const [nx,ny]=path.at(path.length-lane[j].distance);
          size=Math.min(size,1.04*Math.hypot(gx-nx,gy-ny));
        }
      }
      // At debug speeds allow more belt travel for the diagonal handoff.
      // Keep the same 0.3 s deadline when the belt slows or stops.
      const handoff=ramp?.receiver ? 160 : 90;
      if(ramp && age!==undefined && travel<handoff && !e){
        // Use the real lane parcel. Follow its roller to the junction *before*
        // joining the moving belt, including when its queue is already stopped.
        const slideTime=.3*.68, slideTravel=90*.68;
        const u=ease(Math.max(age/slideTime,travel/slideTravel));
        const v=ease(Math.max((age-slideTime)/(.3-slideTime),(travel-slideTravel)/(handoff-slideTravel)));
        const x=mix(ramp.sx,ramp.bx,u), y=mix(ramp.sy,ramp.by,u);
        const height=ramp.receiver ? bob*v : Math.sin(Math.PI*u)*(ramp.lift?3:9);
        const width=mix(51*depthScale(y),size,v);
        const draw=()=>parcel(p,item.id,item.rank,mix(x,gx,v),mix(y,gy,v)-cargoHeight,width,height);
        (ramp.forward || (onRollers && y<gy+32) ? front : flights).push(draw);
        continue;
      }
      if(!visible(p.view,...screen(p.view,gx,gy),58*p.view.scale,78*p.view.scale))continue;
      const y=gy-cargoHeight+entering*7;
      p.image('shadow',gx+1,y+size*.31,size*1.08,size*.47,0,false,1-bob/88);
      const batch=onRollers ? overRollers : cargo;
      batch.push([item.id,item.rank,gx,y-bob,size]);
    }
    for(const [id,rank,x,y,size] of cargo)food(p,id,rank,x,y,size);
    cargo.length=0;
  }
  // Rear-facing lifts and their cargo pass behind the housing. Only a
  // forward outlet can occlude the front edge of the machine's bench.
  for(const draw of flights)draw();
  return {ramps,front,overRollers,opacity};
}

// Give the first blueprint the whole workbench before the line is installed.
// Plant in the gap between orchard and hall. The treetops drift more slowly
// than the workshop when the player pans, and pivot at the root in the wind.
const grove: [string,number,number,number][] = [
  ['orchardApple',-431,-306,212], ['sweetCorn',-248,-321,157],
  ['orchardPear',438,-267,190], ['meadow',331,-288,128],
  ['orchardPear',-842,1168,204], ['meadow',-679,1230,123],
  ['orchardApple',711,1212,218], ['sweetCorn',532,1320,194],
  ['meadow',-371,1385,146], ['orchardPear',-635,1594,201],
  ['sweetCorn',-1071,854,222], ['orchardApple',1172,1019,204],
];
function garden(p:Layer,time:number) {
  p.layer('horizon',1,.22);
  p.layer('meadow',1,.062);
  const {dx,dy,scale,bottom}=p.view;
  const ox=(375-dx)/scale*.062,oy=(((bottom-10)/2-dy)/scale-550)*.062;
  for(const [key,x,y,w] of grove){
    const h=p.height(key,w), sway=Math.sin(time*1.9+x*.019);
    const angle=.015*sway+.011*Math.sin(time*2.5+y*.06);
    p.image('shadow',x+ox+6,y+oy-5,w*1.05,w*.35,0,false,.68);
    p.image(key,x+ox+angle*h*.43,y+oy-h*.47,w,h,angle,x<0);
  }
  // Small visitors share the orchard's camera motion, including on expansion.
  for (const side of [-1, 1]) {
    const { dx: hop, lift, frame, flip } = forage(time + (side < 0 ? .6 : 2.7));
    const x = ox + (side < 0 ? -186 : 295) + hop, y = oy + (side < 0 ? -246 : -203);
    const [sx, sy] = screen(p.view, x, y - lift);
    const size = 53 * scale;
    if (!visible(p.view, sx, sy, size * 1.4, size * 2)) continue;
    p.image('shadow', x, y, 54, 17, 0, false, .55 - lift * .017);
    sparrow(p.paint, sx, sy, size, frame, flip);
  }
}

// The first visit can precede unlocking the corn field. The planning desk is
// scenery only, and is cleared before the actual machine hit target appears.
function workSpot(scene:Scenery) {
  if(!scene.factory.state.open[0])return {x:151,y:486,size:153};
  const t=scene.view.stage===3 ? ease(scene.view.expansion?.progress??1) : 0;
  return {x:mix(275,-64,t),y:mix(264,893,t),size:116};
}

// Both clocks keep the same time on an expansion. The late tower is viewed
// obliquely, so project the tips onto its painted dial before rotating the hands.
function clockHands(p: Layer, x: number, y: number, time: number, alpha: number, tower = false) {
  const hand = (a: number, length: number, height: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    const u = tower ? .882 * c + .035 * s : c, v = tower ? .132 * c + s : s;
    // The brass hub lies 17 pixels along a 158-pixel needle.
    const radius = length * (0.5 - 17 / 158);
    p.image('clockHand', x + u * radius, y + v * radius,
      length * Math.hypot(u, v), height, Math.atan2(v, u), false, alpha);
  };
  const minutes = 8 + time * 1.2;
  hand(tau * ((10 + minutes / 60) / 12 - .25), tower ? 42 : 23, tower ? 14 : 7.5);
  hand(tau * (minutes / 60 - .25), tower ? 56 : 30, tower ? 12 : 6.9);
}

function furnishings(p:Layer,scene:Scenery) {
  const {time,view,factory}=scene;
  const {stage,expansion}=view;
  const alpha=expansion ? ease((expansion.progress-.36)/.44) : 1;
  const opening=!factory.state.open[0];
  if(stage!==3){
    const [x,y]=outlines[stage][0];
    const cy=y-(stage===0?239:257);
    p.image('hallClock',x,cy,101,106,0,false,alpha);
    clockHands(p, x, cy, time, alpha);
    const shine=Math.max(0,Math.cos(time*1.17))**7;
    if(shine>.04)p.image('glint',x+28,y-(stage===0?264:282),34*shine,34*shine,0,false,alpha);
  }
  if(stage===0 || stage===1){
    const x=stage===0?-738:-872,y=stage===0?556:607;
    shadow(p,x,y,89);
    p.image('plant',x,y-52,95);
    const u=stage===0?470:878;
    const v=stage===0?400:574;
    shadow(p,u,v,112);
    p.image('crate',u,v-48,112);
  }
  if(stage===0 || stage===2) {
    const x=stage===0?-465:-951, y=stage===0?193:236;
    shadow(p,x,y,58);
    p.image('lamp',x,y-71,58);
    p.image('warmth',x,y-111,110,110,0,false,.18+.11*Math.sin(2.2*time));
  }
  if(opening && !scene.stations.some(s=>s.id===0)) {
    shadow(p,-66,454,256);
    p.image('draftingBoard',-66,350,332);
    const gleam=Math.max(0,Math.sin(time*2.22))**4;
    if(gleam>.02)p.image('glint',-147,292,36*gleam);
    shadow(p,-332,551,126);
    p.image('delivery',-337,490,162);
  }
}

// The mechanic keeps the same boot anchor in all eight poses. The arm reaches
// a separate toolbox and the glint appears only at the bottom of the stroke.
function mechanic(p:Layer,scene:Scenery,{x,y,size}:ReturnType<typeof workSpot>) {
  const {time,motion}=scene;
  const opening=!scene.factory.state.open[0];
  const age=motion.serviceAge;
  const cycle=(time+1.1)%6.8;
  const working=cycle>2 && cycle<3.96;
  const step=(cycle-2)%.98;
  const cheer=age>=0 && age<1.23;
  const frame=cheer ? (age<.24?2:age<.92?3:1) :
    working ? (step<.28?4:step<.40?5:step<.65?6:step<.82?7:0) :
    cycle<.13||cycle>5.54 && cycle<5.67 ? 1 : cycle>4.84 && cycle<5.46 && opening ? 2 : 0;
  const jump=cheer?Math.sin(Math.PI*clamp01((age-.2)/.5))*size*.18:0;
  const hit=frame===6?Math.sin(Math.PI*(step-.40)/.25):0;
  const bob=Math.sin(time*4)*1.25;
  const lift=jump-hit*3+bob;
  const boxX=x-size*.51, boxY=y-size*.076;
  shadow(p,boxX,boxY,size*.39);
  p.image('tools',boxX,boxY-size*.146,size*.32,size*.355,hit*.055);
  p.image('shadow',x+3,y,size*.84-jump*.57,size*.22);
  p.image('tech'+frame,x,y-size*.472-lift,size*224/185,size);
  if(hit>.05)p.image('glint',boxX+size*.125,boxY-size*.27,4+hit*size*.18);
  // One bead leaves the ear on the second downstroke, then falls clear
  // of the returning wrench. It follows the same camera as the mechanic.
  if(!cheer && cycle>3.39 && cycle<3.88){
    const t=(cycle-3.39)/.49;
    const [px,py]=screen(p.view,x+size*(.33+.22*t),y-size*(.66+.5*t-.93*t*t));
    const d=size*p.view.scale*.183*Math.sin(Math.PI*t);
    if (d>.5 && visible(p.view,px,py,d,d)) p.paint.image('uiDrop',px,py,d,d,1-t*t,-.89+.78*t);
  }
  if(cheer && age>.22 && age<.91) {
    const q=(age-.22)/.69;
    for(const sign of [-1,1]){
      const w=8+Math.sin(q*Math.PI)*21;
      p.image('glint',x+sign*(38+37*q),y-size*(.89+.42*q),w,w,sign*q,false,1-q*q);
    }
  }
}

function opening(p:Layer,x:number,y:number,time:number) {
  cast(p,'popper',x-49,y+170,180,180,82);
  shadow(p,x-204,y+137,203);
  p.image('timber',x-294,y+12,150);
  p.image('plan',x-217,y+54,178);
  shadow(p,x-49,y+173,235);
  p.image('footprint'+benchTurn(0,0),x-18,y+183,350,270);
  p.image('selection',x-49,y+115,340,142,0,false,.9);
  p.image(benchKey(0,benchTurn(0,0)),x-49,y+113,282,255);
  shadow(p,x-49,y+97,139);
  mounts(p,'popper',x-49,y+88,180,false,0);
  p.image('popper',x-49,y-2,180);
  p.image('glint',x-125,y-63,32+7*Math.sin(time*3));
  p.image('glint',x+26,y+49,26-6*Math.sin(time*3));
}

// The base stays bolted down while a new motor lifts off or drops into place.
function mounts(p:Layer,key:string,x:number,foot:number,size:number,flip:boolean,lift:number) {
  for(const point of machineRigs[key].feet) {
    const [px,py]=machinePoint(x,foot,size,flip,point);
    p.image('shadow',px+2,py+1,size*.24,size*.075,0,false,.87-clamp01(lift/80));
    p.image('footRing',px,py,size*.142,size*.076);
  }
}

function anchor(b:Body,point:Point):Point {
  return machinePoint(b.motor,b.foot,b.w,b.flip,point);
}

function drive(p:Layer,b:Body,phase:number) {
  const left=b.turn>0, dir=left?-1:1;
  for(const [u,v,radius] of b.rig.drive) {
    const [x,y]=anchor(b,[u,v]);
    const r=radius*b.w/machinePixels, d=2*r*p.view.scale;
    const [px,py]=screen(p.view,x,y);
    if(!visible(p.view,px,py,d,d))continue;
    // One tooth pitch of the six-tooth gear. Each frame is projected onto
    // the side plate so the axle and the tilt stay fixed as the wheel turns.
    const key='works/flywheel', [,,width,cell]=p.paint.entry(key).rect;
    const frames=width/cell, frame=Math.floor(phase*6*frames)%frames;
    p.paint.image(key,px,py,d,d,1,0,left,undefined,[frame*cell,0,cell,cell]);
    if(d>6) {
      const a=tau*phase, dx=.58*r*Math.cos(a);
      p.image('stud',x+dir*.73*dx,y+.89*.58*r*Math.sin(a)-.30*dx,.56*r);
      p.image('glint',x-.45*r,y-.49*r,.82*r,undefined,0,false,.53);
    }
  }
}

function pop(p:Layer,x:number,y:number,size:number,phase:number,count:number) {
  for(let i=0;i<count;i++) {
    const t=(phase+i/count)%1, arc=4*t*(1-t);
    const d=size*(.68+arc*.32);
    p.image('kernel',x+(t-.5)*size*1.8,y-arc*size*(1+.23*i),d,d,t*3+i,false,ease(arc*4));
  }
}

// Each head has a working edge and a separate food position. For example,
// the two highest nut cutters use two and three staggered blades.
function processLane(p:Layer,b:Body,i:number,phase:number,cycle:number) {
  const {id,rig}=b;
  const [x,y]=anchor(b,rig.lanes[i]), [sx,sy]=anchor(b,rig.source[i]);
  const z=b.w/154, dir=b.flip?-1:1;
  const t=(phase+i*.41)%1, spin=t*tau;
  const stroke=clamp01(ease((cycle-.09-i*.055)/.3)-ease((cycle-.58-i*.055)/.24)+b.kick*.38);
  const diameter=(rig.lanes.length>1?14:18)*z;
  if(id===0) {
    pop(p,x,y,diameter,t,p.view.scale>.54?3:2);
    if(p.view.scale>.54)steam(p,sx,sy-16*z,t,.6);
    return;
  }
  if(id===1) {
    const h=diameter*(.64+.52*stroke);
    p.image('piston',sx,sy+h*.5-7*z,diameter*.85,h);
    p.image('warmth',x,y,diameter*3,diameter*1.6,0,false,stroke*.57);
    steam(p,x,y-10*z,t);
    return;
  }

  const rice=id>=8, kind=flavour(id), pulse=Math.sin(t*Math.PI);
  if(kind===0 && !rice) {
    p.image('butterPat',mix(sx,x,t),mix(sy,y,t),diameter*(1-t*.43),undefined,t*.6,false,ease(pulse*4));
    pop(p,x+8*dir*z,y,diameter*.76,(t+.28)%1,1);
  } else if(kind<=2 || (kind===5 && rice)) {
    const drop=kind===0?'milkDrop':kind===1?'caramelDrop':kind===2?'jamDrop':'cocoaDrop';
    const drip=t*t, sway=kind===2 ? dir*5*z*Math.sin(spin) : 0;
    const width=diameter*(.57+.26*pulse);
    if(kind===0)p.image('die0',sx,sy+(stroke*3-5)*z,diameter*.93);
    p.image(drop,mix(sx,x,drip)+sway,mix(sy,y,drip),width,width*(1.07+.33*pulse),0,false,ease(pulse*5));
    if(kind===1 || kind===5) {
      const a=spin*(rice?-1:1);
      p.image('glint',x+Math.cos(a)*diameter*.62,y+Math.sin(a)*diameter*.26,diameter*.81,undefined,0,false,pulse);
    }
  } else if(kind===3) {
    if(rice) {
      p.image('hazelnut',mix(sx,x,t)+dir*4*z*pulse,mix(sy,y,t*t),diameter*.8,undefined,t*4,false,ease(pulse*4));
    } else {
      const cut=ease((t-.16)/.28)-ease((t-.54)/.36);
      p.image('knife',mix(sx,x,cut),mix(sy,y,cut)-6*z,diameter*1.7,undefined,dir*.2);
    }
  } else if(kind===4) {
    if(rice) {
      const angle=dir*-.32;
      p.image('roller',mix(sx,x,.5),mix(sy,y,.5),diameter*1.9,diameter*(.82+.07*Math.sin(spin*3)),angle);
      p.image('glint',mix(sx,x,t),mix(sy,y,t),diameter*.8,undefined,0,false,pulse);
    } else {
      pop(p,x,y,diameter*.88,t,1);
      p.image('warmth',sx,sy,diameter*2,diameter,0,false,pulse*.68);
    }
  } else {
    p.image('cocoaChip',mix(sx,x,t),mix(sy,y,t),diameter,undefined,-dir*.24,false,ease(pulse*4));
    p.image('piston',mix(sx,x,stroke),mix(sy,y,stroke)-diameter*.61,diameter*.88);
  }
}

function pack(p:Layer,b:Body,phase:number,cycle:number,age?:number) {
  const {rig,id,w}=b;
  const seal=age===undefined?0:1-ease((age-.04)/.14);
  const closing=Math.max(seal,ease((cycle-.62)/.32));
  const width=w*(rig.lanes.length>1 ? .18 : .23);
  for(let i=0;i<rig.lanes.length;i++) {
    const [x,y]=anchor(b,rig.lanes[i]), [sx,sy]=anchor(b,rig.source[i]);
    if(id===14) {
      if(i===0 && age===undefined && cycle<.73)pop(p,x,y,width*.49,phase,2);
      if(i===rig.lanes.length-1) {
        const h=width*(.42+.32*closing);
        p.image('piston',mix(sx,x,closing),mix(sy,y,closing)-h/2,width*.73,h);
      }
    } else {
      const gap=width*(.21+.27*(1-closing));
      p.image('jaw',mix(sx,x,closing),y-gap,width,width*.49);
      p.image('jaw',x,y+gap,width,width*.49,Math.PI);
    }
  }
  if(age===undefined)return;
  // A single parcel is confirmed at the sealer, even for a twin-head model.
  const [ox,y]=anchor(b,rig.out[rig.out.length-1]);
  const cx=b.x+Math.max(-18,Math.min(18,ox-b.x));
  const t=age/.45, formed=ease(t/.32), fade=1-ease((t-.58)/.42);
  const size=Math.min(53,w*.44)*(.4+formed*.6);
  const lift=12*formed+6*Math.sin(Math.PI*formed);
  p.image('shadow',cx,y+7,size*1.18,size*.44,0,false,fade*formed);
  p.image('bundle',cx,y-lift,size,size,.12*(1-formed),false,fade*ease(t*6));
}

function warehouse(p:Layer,scene:Scenery,id:number,shade:boolean) {
  const {factory,view,time,packing}=scene, paint=p.paint;
  const {x:anchor,top,height}=storePlacement(view,factory.state.stage,id);
  const key=storeModel(id)+'Iso', width=height/p.height(key,1);
  const x=anchor+height*34/280;
  if(shade){
    const z=view.scale;
    const sill=top+height*.85;
    cast(p,key,(x-view.dx)/z,(sill-view.dy)/z,width/z,height/z);
    if(visible(view,x,sill,width*1.34,width*.52)) {
      // Both sill posts sit on the sloping front edge of the timber bay.
      paint.image('works/shadow',anchor,sill,width*1.02,width*.23,1,Math.atan(.365));
      for(const side of [-1,1]) {
        const offset=side*width*.27;
        paint.image('works/shadow',anchor+offset,sill+offset*.365,width*.29,width*.13);
      }
    }
    return;
  }
  if(!visible(view,x,top+height/2,width,height))return;
  paint.image('works/'+key,x,top+height/2,width,height);
  const door=packing.door(id,time);
  const y=top+height*(142+.213*197)/280;
  const face=width*196/280;
  if(door>0 && visible(view,x,y,width*.88,height*.52))
    paint.image('works/warmth',anchor,y,face*.88,height*.52,door*.65);
  for(const sign of [-1,1]) {
    const dx=sign*face*(.217+.092*door), dy=dx*.365;
    if(visible(view,anchor+dx,y+dy,face*.157,height*.31))
      paint.image('works/shutter',anchor+dx,y+dy,face*.157,face*.31,1,0,sign>0);
  }
}

function landing(p:Layer,x:number,y:number,t:number) {
  if (t<=0 || t>=1) return;
  for(const s of [-1,1]){
    const r=22+t*31;
    p.image('puff',x+s*(50+53*t),y+53-24*t,r,r,-t*s,false,1-ease(t));
  }
}

function machineBody(scene:Scenery,{id,x,y,pending}:Station) {
  const {motion,factory,view}=scene;
  const {speed}=factory.state.units[id];
  const pose=motion.pose(id,speed);
  const displayed=pose?.speed ?? speed;
  const deluxe=deluxeEquipment(id,displayed);
  const key=machineModel(id,displayed), rig=machineRigs[key];
  const kick=motion.impulse(id);
  const scale=depthScale(y);
  const turn=benchTurn(factory.state.stage,id), flip=housingFlip(id,turn);
  // The painting already contains the isometric projection. Only mirror it
  // around its centreline, even during a model swap or an expansion.
  const w=rig.size*scale*(pose?.scale??1);
  const e=view.expansion;
  const lift=(pose?.lift??0)+(e && e.to===3 && id!==7 && id!==13 ? 28*Math.sin(Math.PI*e.progress) : 0);
  const seat=y+rig.foot*scale;
  const foot=seat-lift+kick*3;
  const motor=x+Math.sign(turn)*rig.offset*scale;
  return {x,y,id,pending,pose,displayed,deluxe,key,rig,kick,scale,w,h:w,seat,foot,lift,motor,turn,flip};
}

type Body = ReturnType<typeof machineBody>;

function motorCast(p:Layer,b:Body,receiver:number) {
  const {key,motor,scale,w,h,seat,foot,flip}=b;
  const ground=seat+70*scale-receiver;
  cast(p,key,motor,ground,w,h,ground-foot,flip,receiver ? .52 : .33);
}

function machineShade(p:Layer,b:Body) {
  const {x,y,scale,pending,turn}=b;
  p.image('footprint'+turn,x+25*scale,y+108*scale,280*scale,216*scale);
  if(!pending)motorCast(p,b,0);
  p.image('shadow',x+4*scale,y+98*scale,224*scale,99*scale);
}

// A tall machine can shade the adjacent tabletop. Clip the projection
// at the recipient's rim so its legs and its motor remain in front.
function tableShade(p:Layer,receiver:Body,bodies:(Body|undefined)[]) {
  const {x,y,turn}=receiver;
  const upstream=bodies.filter((b):b is Body=>!!b && b!==receiver && !b.pending &&
    b.y<y && y-b.y<sunRay.y*b.h+60 && b.motor<x && x-b.motor<100+b.w/2+sunRay.x*b.h);
  if(!upstream.length)return;
  const frame=benchFrame(turn);
  const top=[[-86,-46],[86,-46],[86,46],[-86,46]].map(([u,v])=>{
    const [dx,dy]=frame.point(u,v,70);
    return screen(p.view,x+dx,y+dy);
  });
  p.paint.reveal(top,0,inside=>{
    const deck=new Layer(inside,p.view);
    for(const body of upstream)motorCast(deck,body,70);
  });
}

function equipment(p:Layer,scene:Scenery,b:Body,bodies:(Body|undefined)[],opacity:number,ramp?:Ramp) {
  const {motion,packing,factory,time,view}=scene;
  const {key,motor:x,y,id,pending,scale,w,h,foot,pose,deluxe,kick,lift,turn,flip,rig}=b;
  const {job}=factory.state.units[id];
  const side=seriesOf(id), active=job && job.progress<1;
  const top=foot-h;
  const cycle=motion.cycle(id,job?.progress??0);
  const trayX=ramp?.sx??x, trayY=(ramp?.sy??foot)-cargoHeight;
  const rear=ramp && !ramp.forward;
  p.image(benchKey(side,turn,deluxe),b.x,y+52*scale,226*scale,204*scale);
  if(!view.expansion)tableShade(p,b,bodies);
  if(rear && opacity>0){
    // A transverse lift can start directly behind the housing. Keep its
    // parcel behind the same face before and after the scheduler releases it.
    const {sx,sy}=ramp;
    p.image('pipeFlange',sx,sy,48*scale,34*scale,0,false,opacity);
    if(job && cycle>.82 && !view.expansion && (!pose || pose.scale>=.95))
      parcel(p,id,job.rank,trayX,trayY,51*scale*ease((cycle-.82)/.18));
  }
  p.image('shadow',x+2,y+29*scale,w*1.09,44*scale,0,false,1-lift/100);
  // The chute meets the deck beneath the discharge lip. Paint the lip
  // over its tilted upper edge, then let the parcel pass over both.
  if(ramp?.forward)chute(p,ramp,opacity);
  if(pending)p.image('selection',x,y+58,234,84,0,false,.86);
  else mounts(p,key,x,b.seat,rig.size*scale,flip,lift);
  const alpha=pending ? .82 : 1;
  p.image(key,x,top+h/2,w,h,0,flip,alpha);
  // The low-resolution lighting mask follows the reversed silhouette, with
  // warm light on the left and shade on the right in both orientations.
  if(flip)p.image('rim-'+key,x,top+h/2,w,h,0,false,.26*alpha);
  if(pending) {
    p.image('plan',x-63,y+30,83);
    return;
  }
  const e=view.expansion;

  if(pose){
    landing(p,x,y,pose.landing);
    if(pose.shine>.01) {
      p.image('spark',x+w*.32,top+h*.26,68*pose.shine);
      p.image('spark',x-w*.4,top+h*.68,43*pose.shine);
    }
    if(pose.scale<.95)return;
  }
  if(e && e.to===3 && view.scale>.45)landing(p,x,y,(e.progress-.81)/.19);
  if(kick>0) {
    p.image('warmth',x,top+h*.52,w*1.5,h*1.44,0,false,kick*.57);
    p.image('spark',x-w*.27,top+h*(.34-.16*(1-kick)),54*kick);
  }
  const phase=(motion.turns[id]+id*.147)%1;
  if(active)drive(p,b,phase);
  if(id>=14){
    const age=packing.packed(id,time);
    if(active || age!==undefined)pack(p,b,phase,cycle,age);
  } else if(active) {
    for(let i=0;i<rig.lanes.length;i++)processLane(p,b,i,phase,cycle);
    if(cycle>.82 && job && !e && !rear) {
      const t=ease((cycle-.82)/.18);
      const size=51*t*scale;
      // Multiple lanes share a collector. The scheduler emits just one item.
      let ox=0, oy=0;
      for(const outlet of rig.out) {
        const [px,py]=anchor(b,outlet);
        ox+=px/rig.out.length;
        oy+=py/rig.out.length;
      }
      if(id<2)p.image(id?'plainRice':'plainPopcorn',ox,oy-11*t,size,size);
      else if(ramp?.forward)parcel(p,job.id,job.rank,mix(ox,trayX,t),mix(oy,trayY,t),size,Math.sin(Math.PI*t)*6);
      else parcel(p,job.id,job.rank,trayX,trayY,size);
    }
  } else if(job && id>=2) {
    // Nothing leaves the tray until the scheduler grants the junction.
    if(!rear)parcel(p,id,job.rank,trayX,trayY,51*scale);
    const lampX=x-w*.32, lampY=top+h*.16;
    const light=Math.pow(.5+.5*Math.cos(time*4.3),3);
    p.image('beacon',lampX,lampY,39);
    p.image('warmth',lampX,lampY-5,61,61,0,false,.09+light*.86);
  }
}

// The tower's feet sit on the inner floor. Keep the wheel, exhaust and
// shadow attached to that pivot during the last expansion and while zooming.
function powerTower(p:Layer,time:number,alpha:number) {
  const y = ringCenter - 167 + 42 * (1 - alpha);
  p.image('powerTower', 0, y, 400, 440, 0, false, alpha);
  clockHands(p, -61, y - 32, time, alpha, true);
  // Each frame is projected onto the sloping front wall. Rotating a flat
  // sprite would also rotate its apparent tilt and make the axle wobble.
  const [px,py]=screen(p.view,-56,y+79), size=64*p.view.scale;
  if(visible(p.view,px,py,size,size)) {
    const key='works/towerWheel', [,,width,cell]=p.paint.entry(key).rect;
    const frame=Math.floor(time*12)%(width/cell);
    p.paint.image(key,px,py,size,size,alpha,0,false,undefined,[frame*cell,0,cell,cell]);
  }
  steam(p, 113, y - 103, time * .59, alpha);
  steam(p, -114, y - 117, time * .68 + .44, alpha);
  const glint = Math.max(0, Math.cos(time * 1.54)) ** 10;
  if (glint > .04) p.image('glint', 40, y - 187, 55 * glint, 55 * glint, 0, false, alpha);
}

// Sunlight is attached to the panes, including when the camera moves.
// The projected strip is narrower than the window so the mullions stay dark.
function windowLight(p:Layer,stage:number) {
  if(stage===3){
    // Follow the mullions on the illuminated side of the fourteen-bay arcade.
    for(let i=2;i<10;i+=2){
      const [x,y]=ringPoint(Math.PI*(1+(i+.5)/14));
      p.image('windowLight',x+151,y+172,413,487,0,false,.13);
    }
    return;
  }
  const [l,t,,b]=bounds[stage], [ax,ay]=projectFloor(l,t), [bx,by]=projectFloor(l,b);
  const count=Math.round(Math.hypot(bx-ax,by-ay)/210);
  for(let i=0;i<count;i++){
    const u=(i+.5)/count;
    p.image('windowLight',mix(ax,bx,u)+151,mix(ay,by,u)+216,413,487,0,false,.16);
  }
}

export function drawWorkshop(paint:Drawing,scene:Scenery) {
  const {view,stations,time,factory}=scene;
  const p=new Layer(paint,view);
  garden(p,time);
  const {stage}=factory.state;
  hall(p,stage,'ground',scene);
  furnishings(p,scene);
  const tower=stage===3 ? ease(((view.expansion?.progress??1)-.34)/.48) : 0;
  const bodies:(Body|undefined)[]=[];
  for(const st of stations)
    if(st.id<18 && !(st.pending && st.id===0))bodies[st.id]=machineBody(scene,st);
  // Use the same edge as the baked floor. A long shadow at the front of
  // the round hall must stop at the lip, above the fascia and garden.
  paint.reveal(outlines[stage].map(point=>screen(view,...point)),0,inside=>{
    const floor=new Layer(inside,view);
    if(tower>0) {
      cast(floor,'powerTower',0,ringCenter-82,400,440,0,false,.43*tower);
      floor.image('shadow',9,ringCenter-19,438,161,0,false,tower);
    }
    for(const st of stations) {
      if(st.id>=18)warehouse(floor,scene,st.id,true);
      else if(bodies[st.id])machineShade(floor,bodies[st.id]!);
    }
  });
  const {ramps,front,overRollers,opacity}=tracks(p,scene,bodies);
  if(tower>0)powerTower(p,time,tower);
  let crewDrawn=false;
  const spot=workSpot(scene);
  for(const {id,x,y,pending} of stations) {
    if(!crewDrawn && y>spot.y){
      mechanic(p,scene,spot);
      crewDrawn=true;
    }
    if(id>=18)warehouse(p,scene,id,false);
    else if(pending && id===0)opening(p,x,y,time);
    else if(visible(view,...screen(view,x,y),316*view.scale,480*view.scale))
      equipment(p,scene,bodies[id]!,bodies,opacity,ramps[id]);
  }
  if(!crewDrawn)mechanic(p,scene,spot);
  // Draw the queue above its entry rollers, including after it stops.
  for(const [id,rank,x,y,size] of overRollers)food(p,id,rank,x,y,size);
  for(const draw of front)draw();
  windowLight(p,stage);
  hall(p,stage,'front',scene);
  paint.image('works/vignette',375,(view.bottom+94)/2,750,view.bottom-94);
}

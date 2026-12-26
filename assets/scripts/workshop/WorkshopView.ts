import type { Drawing } from '../Decor';
import { goodsFrame } from '../Paint';
import { screen, storePlacement } from './FactoryMap';
import type { Scenery, View } from './FactoryMap';
import { clamp01, ease } from './WorkshopMotion';
import { deluxeEquipment, flavour, lineLayout, location, machineModel, riceCake, seriesOf, storeModel } from './WorkshopLayout';

const tau = 2 * Math.PI;
const mix = (a:number,b:number,t:number) => a + (b-a)*t;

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

  layer(key: string, opacity = 1) {
    const [x, y, w, h] = this.paint.entry('works/' + key).world!;
    this.image(key, x, y, w, h, 0, false, opacity);
  }

}

function shadow(p: Layer, x: number, y: number, w: number) {
  p.image('shadow', x + 4, y, w * 1.32, w * .4);
}

function steam(p: Layer, x: number, y: number, phase: number) {
  const a = phase % 1, r = 13 + 31*a;
  p.image('puff',x+Math.sin(5*a)*9,y-a*54,r,r,-a*.35,false,.51*Math.sin(a*Math.PI));
}

function food(p:Layer,id:number,rank:number,x:number,y:number,size:number) {
  const [px,py]=screen(p.view,x,y), width=size*p.view.scale;
  if(!visible(p.view,px,py,width,width))return;
  if(seriesOf(id))p.paint.image('works/'+riceCake(flavour(id),rank),px,py,width,width);
  else p.paint.art('harvest',goodsFrame(flavour(id),rank),px,py,width);
}

function parcel(p:Layer, id:number, rank:number, x:number, y:number, size=51, lift=0) {
  p.image('shadow',x+1,y+size*.31,size*1.08,size*.47,0,false,1-lift/88);
  food(p,id,rank,x,y-lift,size);
}

// Draw the moving seams as one run of strokes, underneath all cargo.
function treads(p:Layer,path:ReturnType<typeof lineLayout>,distance:number) {
  if (!p.paint.path) return;
  const {at,length}=path, z=p.view.scale;
  const pitch=42;
  for(let d=distance%pitch;d<length-15;d+=pitch) {
    if(d<15)continue;
    const [x,y]=screen(p.view,...at(d));
    if(x < -22*z || x>750+22*z || y<94-22*z || y>p.view.bottom+22*z)continue;
    const [ax,ay]=at(d-4),[bx,by]=at(d+4);
    const r=19*z/Math.hypot(bx-ax,by-ay);
    const dx=(ay-by)*r, dy=(bx-ax)*r;
    p.paint.path([[x-dx,y-dy],[x+dx,y+dy]],'#d2ecff52',2.4*z);
  }
}

function factoryFloor(p:Layer, stage:number) {
  const e=p.view.expansion, key='ground'+stage;
  if (!e) return p.layer(key);
  // Uncover the added right wing first. Later halls open from the centre.
  // Both floor plates remain at their baked world scale throughout the move.
  const t=ease((e.progress-.06)/.76);
  if (t<1) p.layer('ground'+e.from,1-ease((t-.42)/.58));
  if (t<=0) return;
  if (t>=1) return p.layer(key);
  const [cx,,width]=p.paint.entry('works/'+key).world!;
  const left=cx-width/2, right=cx+width/2;
  const a=stage===1 ? left : mix(cx,left,t);
  const b=mix(stage===1?left:cx,right,t);
  const [x]=screen(p.view,a,0),[end]=screen(p.view,b,0);
  p.paint.reveal([[x,94],[end,94],[end,p.view.bottom],[x,p.view.bottom]],0,
    inside=>new Layer(inside,p.view).layer(key));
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
  const key='track'+(stage===3?2:stage===2?1:0);
  const [x,y,w,h]=p.paint.entry('works/'+key).world!;
  p.image(key,s?x:-x,y,w,h,0,!s,alpha);
}

function chute(p:Layer,stage:number,id:number,opacity:number) {
  const path=lineLayout(stage,seriesOf(id)), d=path.ports[flavour(id)];
  if (d<0 || opacity<=0) return;
  const [x,y]=location(stage,id), [bx,by]=path.at(path.length-d);
  const dx=bx-x, dy=by-y, length=Math.hypot(dx,dy);
  const offset=.5+(32-22)/(2*length);
  p.image('spur',x+dx*offset,y+dy*offset,77,length-32-22,Math.atan2(-dx,dy),false,opacity);
}

function tracks(p:Layer, scene:Scenery) {
  const {stage,lanes,open}=scene.factory.state, e=p.view.expansion;
  const blend=e?ease((e.progress-.25)/.5):1;
  // Departures cross the front of a machine. Draw these after the housings,
  // using the actual lane parcel rather than spawning a second food sprite.
  const flights: (()=>void)[]=[];
  // Paint all contact shadows first. Alternating their texture with the food
  // atlas breaks batching for every single parcel in a backed-up queue.
  const cargo: [number, number, number, number, number][]=[];
  for(let s=0;s<2;s++) {
    if(!open[16+s]) continue;
    const path=lineLayout(stage,s);
    if(e && stage>1 && blend<1)rail(p,e.from,s,1-blend);
    rail(p,stage,s,stage===1?1:blend);
    if(blend>.5 || stage===1)treads(p,path,scene.beltTravel[s]);
    for(const m of scene.stations) {
      if(m.id<2||m.id>=14||seriesOf(m.id)!==s||m.pending) continue;
      if(e && stage===3){
        chute(p,e.from,m.id,1-ease(e.progress/.28));
        chute(p,stage,m.id,ease((e.progress-.68)/.32));
      } else chute(p,stage,m.id,1);
    }
    for(const item of lanes[s]) {
      const port=path.ports[flavour(item.id)];
      let [gx,gy]=path.at(path.length-item.distance);
      if(e && blend<1){
        const old=lineLayout(e.from,s), previous=old.ports[flavour(item.id)];
        if(previous>=0){
          const [ox,oy]=old.at(old.length-item.distance*previous/port);
          gx=mix(ox,gx,blend);
          gy=mix(oy,gy,blend);
        }
      }
      const age=scene.packing.released(item,scene.time);
      if(age!==undefined && port-item.distance<90 && !e){
        const t=clamp01(Math.max(age/.3,(port-item.distance)/90));
        const [x,y]=location(stage,item.id);
        const u=ease(t), height=4*t*(1-t)*(seriesOf(item.id)?24:53);
        flights.push(()=>parcel(p,item.id,item.rank,mix(x,gx,u),mix(y+52,gy-9,u),51,height));
        continue;
      }
      if(!visible(p.view,...screen(p.view,gx,gy),58*p.view.scale,78*p.view.scale))continue;
      // Bob over the joints by travelled distance: stopped parcels stay still.
      const entering=1-clamp01(item.distance/32);
      const bob=(1-entering)*(1-Math.cos((port-item.distance)*tau/84))*1.5;
      const y=gy-9+entering*7, size=51-entering*15;
      p.image('shadow',gx+1,y+size*.31,size*1.08,size*.47,0,false,1-bob/88);
      cargo.push([item.id,item.rank,gx,y-bob,size]);
    }
    for(const [id,rank,x,y,size] of cargo)food(p,id,rank,x,y,size);
    cargo.length=0;
  }
  return flights;
}

// Give the first blueprint the whole workbench before the line is installed.
function opening(p:Layer,x:number,y:number,time:number) {
  shadow(p,x-204,y+137,203);
  p.image('timber',x-294,y+12,150);
  p.image('plan',x-217,y+54,178);
  shadow(p,x-49,y+151,235);
  p.image('selection',x-49,y+115,340,142,0,false,.9);
  p.image('base0',x-49,y+115,259);
  p.image('popper',x-49,y+3,180);
  p.image('glint',x-125,y-63,32+7*Math.sin(time*3));
  p.image('glint',x+26,y+49,26-6*Math.sin(time*3));
}

// Crank centres and bowl openings, measured on each baked silhouette.
// The open kettles, drums and tall dispensers have different working heights.
const mixers = [
  // bowl x, bowl y, flywheel x, flywheel y
  [[.37,.34,.75,.58],[.32,.48,.86,.46],[.29,.53,.78,.5],[.48,.46,.78,.64],[.5,.56,.87,.54],[.48,.55,.88,.55]],
  [[.42,.56,.81,.52],[.43,.57,.84,.53],[.38,.5,.79,.58],[.45,.58,.82,.67],[.51,.55,.83,.58],[.54,.61,.86,.36]],
  [[.4,.53,.75,.48],[.39,.57,.8,.44],[.51,.51,.84,.63],[.48,.47,.76,.56],[.49,.54,.88,.72],[.5,.56,.84,.66]],
  [[.35,.51,.78,.45],[.37,.47,.79,.53],[.48,.58,.8,.5],[.42,.53,.83,.45],[.51,.55,.86,.43],[.48,.51,.83,.47]],
  [[.44,.55,.81,.56],[.4,.51,.82,.49],[.47,.51,.82,.4],[.48,.49,.79,.52],[.49,.48,.79,.42],[.5,.53,.53,.51]],
  [[.4,.58,.79,.54],[.49,.58,.83,.47],[.47,.58,.86,.47],[.44,.46,.76,.53],[.5,.56,.85,.55],[.49,.59,.83,.42]]
];

function mixer(p:Layer,id:number,speed:number,x:number,top:number,w:number,h:number,turn:number) {
  const [bx,by,fx,fy]=id===0 ? (speed>=4?[.44,.48,.8,.61]:[.42,.46,.72,.62]) :
    mixers[flavour(id)][Math.floor(speed/2)];
  const cx=x+w*(bx-.5), cy=top+h*by;
  const ax=x+w*(fx-.5), ay=top+h*fy, diameter=Math.min(w,h)*.33;
  const angle=turn*tau;
  p.image('flywheel',ax,ay,diameter,diameter,angle);
  if (p.view.scale>.54) {
    if(id>=2 && id<=4 && Math.floor(speed/2)===2) {
      // Bolts follow the tilted elliptical lip of each open drum.
      const x0=x-w*(id===2 ? .19 : id===3 ? .17 : .05), y0=top+h*(id===4 ? .45 : .55);
      for(let i=0;i<5;i++){
        const a=i*tau/5+angle, u=w*.234*Math.cos(a), v=h*.30*Math.sin(a);
        p.image('stud',x0+u*.93-v*.37,y0+u*.37+v*.93,i===0?12:8);
      }
    }
    // The link runs from the off-centre crank pin into the mixing bowl.
    const px=ax+Math.cos(angle)*diameter*.25, py=ay+Math.sin(angle)*diameter*.25;
    const tx=cx+Math.cos(angle)*w*.1, ty=cy+Math.sin(angle)*h*.06;
    p.image('shaft',(px+tx)/2,(py+ty)/2,Math.hypot(px-tx,py-ty)+8,12,Math.atan2(py-ty,px-tx));
  }
  const count=p.view.scale>.54?3:1;
  for(let i=0;i<count;i++) {
    const t=(turn+i*.345)%1, arc=4*t*(1-t);
    const dy=Math.min(h*by*.84,27+9*i);
    const size=(15+arc*8)*(id===0?1:.87);
    p.image('kernel',cx+w*((t-.5)*.29+(i-1)*.054),cy-arc*dy,size,size,t*4+i,false,ease(arc*3));
  }
}

function press(p:Layer,id:number,speed:number,x:number,top:number,w:number,h:number,cycle:number,kick:number) {
  const down=clamp01(ease((cycle-.08)/.32)-ease((cycle-.62)/.22)+kick*.52);
  const deck=top+h*.82;
  const twin=id>=8 && ((speed>=8 && speed<10) || (id===8 && speed>=6));
  const width=w*(twin ? .295 : .53), height=width*.68;
  const y=deck-height*.43-(1-down)*Math.min(30,h*.21);
  p.image('warmth',x,deck,w*.9,h*.44,0,false,down*.84);
  const mount=top+h*(twin ? .53 : .42);
  for(let i=0;i<(twin?2:1);i++){
    const dx=twin ? x+(i-.5)*w*.33 : x;
    p.image('shaft',dx,(mount+y)/2,Math.abs(y-mount)+13,twin?11:15,Math.PI/2);
    p.image(id===1?'piston':'die'+flavour(id),dx,y,width,height);
  }
  if(cycle>.66 && p.view.scale>.54)steam(p,x-w*.23,deck-8,(cycle-.66)/.34);
}

function pack(p:Layer,id:number,x:number,top:number,w:number,h:number,cycle:number,age?:number) {
  const y=top+h*.65, width=w*.65, height=width*.24;
  const seal=age===undefined?0:1-ease((age-.04)/.14);
  const closing=Math.max(seal,ease((cycle-.62)/.32));
  const gap=height*.435+(1-closing)*h*.15;
  const cx=x+(id===15?-.046:0)*w;
  p.image('jaw',cx,y-gap,width,height);
  p.image('jaw',cx,y+gap,width,height,Math.PI);
  if(age===undefined) return;
  const t=age/.45, u=ease(t/.6);
  const size=56*(.4+u*.6);
  p.image('bundle',cx,y+u*42-14*Math.sin(Math.PI*u)+16*t*t,size,size,.12*(1-u),false,
    ease(t*6)*(1-ease((t-.65)/.35)));
}

function warehouse(p:Layer,scene:Scenery,id:number) {
  const {factory,view,time,packing}=scene, paint=p.paint;
  const {x,top,height}=storePlacement(view,factory.state.stage,id);
  const key=storeModel(id), width=height/p.height(key,1);
  if(visible(view,x+4*view.scale,top+height*.94,width*1.34,width*.36))
    paint.image('works/shadow',x+4*view.scale,top+height*.94,width*1.34,width*.36);
  if(!visible(view,x,top+height/2,width,height))return;
  paint.image('works/'+key,x,top+height/2,width,height);
  const door=packing.door(id,time);
  const y=top+height*.713;
  if(door>0 && visible(view,x,y,width*.88,height*.52))
    paint.image('works/warmth',x,y,width*.88,height*.52,door*.65);
  for(const sign of [-1,1]) {
    const dx=width*(.217+.092*door);
    if(visible(view,x+sign*dx,y,width*.157,height*.31))
      paint.image('works/shutter',x+sign*dx,y,width*.157,height*.31,1,0,sign>0);
  }
}

function landing(p:Layer,x:number,y:number,t:number) {
  if (t<=0 || t>=1) return;
  for(const s of [-1,1]){
    const r=22+t*31;
    p.image('puff',x+s*(50+53*t),y+53-24*t,r,r,-t*s,false,1-ease(t));
  }
}

function equipment(p:Layer,scene:Scenery,id:number,x:number,y:number,pending:boolean) {
  const {motion,packing,factory,time,view}=scene;
  const {job,speed}=factory.state.units[id];
  const pose=motion.pose(id,speed);
  const displayed=pose?.speed ?? speed;
  const deluxe=deluxeEquipment(id,displayed);
  const key=machineModel(id,displayed);
  const side=seriesOf(id), active=job && job.progress<1;
  const kick=motion.impulse(id);
  const width=(id<2||id>=14) && !deluxe ? 142 : 156;
  const w=width * Math.min(1, width / p.height(key,width)) * (pose?.scale ?? 1);
  const h=p.height(key,w);
  shadow(p,x+3,y+88,183);
  p.image((deluxe?'deluxe':'base')+side,x,y+62,190);
  if(pending) {
    p.image('selection',x,y+58,234,84,0,false,.86);
    p.image(key,x,y+33-h/2,w,h,0,false,.82);
    p.image('plan',x-63,y+30,83);
    return;
  }
  const e=view.expansion;
  const lift=e && e.to===3 && id!==7 && id!==13 ? 28*Math.sin(Math.PI*e.progress) : 0;
  const top=y+62-h-(pose?.lift ?? 0)-lift+kick*7;
  p.image(key,x,top+h/2,w,h);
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
  const cycle=motion.cycle(id,job?.progress??0);
  if(id>=14){
    const age=packing.packed(id,time);
    if(active || age!==undefined)pack(p,id,x,top,w,h,cycle,age);
  } else if(active) {
    if(side)press(p,id,speed,x,top,w,h,cycle,kick);
    else {
      mixer(p,id,speed,x,top,w,h,(motion.turns[id]+id*.147)%1);
      if(view.scale>.54)steam(p,x+w*.25,top+h*.18,time*.72+id*.19);
    }
    if(cycle>.82 && job && !e) {
      const t=ease((cycle-.82)/.18);
      const size=51*t;
      if(id<2)p.image(id?'plainRice':'plainPopcorn',x,y+44-11*t,size,size);
      else parcel(p,job.id,job.rank,x,y+30+t*22,size,Math.sin(Math.PI*t)*(side?8:18));
    }
  } else if(job && id>=2) {
    // Nothing leaves the tray until the scheduler grants the junction.
    parcel(p,id,job.rank,x,y+52);
    const lampX=x-w*.32, lampY=top+h*.16;
    const light=Math.pow(.5+.5*Math.cos(time*4.3),3);
    p.image('beacon',lampX,lampY,39);
    p.image('warmth',lampX,lampY-5,61,61,0,false,.09+light*.86);
  }
}

export function drawWorkshop(paint:Drawing,scene:Scenery) {
  const {view,stations,time,factory}=scene;
  const p=new Layer(paint,view);
  p.layer('horizon');
  p.layer('meadow');
  factoryFloor(p,factory.state.stage);
  const flights=tracks(p,scene);
  for(const {id,x,y,pending} of stations) {
    if(id>=18)warehouse(p,scene,id);
    else if(pending && id===0)opening(p,x,y,time);
    else if(visible(view,...screen(view,x,y),276*view.scale,420*view.scale))
      equipment(p,scene,id,x,y,pending);
  }
  for(const draw of flights)draw();
  paint.image('works/vignette',375,(view.bottom+94)/2,750,view.bottom-94);
}

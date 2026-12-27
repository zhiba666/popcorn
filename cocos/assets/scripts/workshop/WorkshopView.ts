import type { Drawing } from '../Decor';
import { goodsFrame } from '../Paint';
import { screen, storePlacement } from './FactoryMap';
import type { Scenery, Station, View } from './FactoryMap';
import { clamp01, ease } from './WorkshopMotion';
import { beltHeight, beltPath, beltSurface, benchFrame, benchKey, benchTurn, bounds, cargoHeight, cargoPath, deluxeEquipment,
  depthScale, feedRamp, flavour, floorAspect, floorOutline, housingFlip, machineModel, projectFloor, riceCake,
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
    this.image(key, x+sx*parallax, y+sy*parallax, w, h, 0, false, opacity);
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
function treads(p:Layer,path:ReturnType<typeof beltPath>,distance:number) {
  if (!p.paint.path) return;
  const {at,length}=path, z=p.view.scale;
  const pitch=42;
  for(let d=distance%pitch;d<length-15;d+=pitch) {
    if(d<15)continue;
    const [x,y]=screen(p.view,...at(d));
    if(x < -22*z || x>750+22*z || y<94-22*z || y>p.view.bottom+22*z)continue;
    const [ax,ay]=at(d-4),[bx,by]=at(d+4);
    // Keep the moving highlights on the rubber inside the two enamel rails.
    const r=21*z/Math.hypot(bx-ax,(by-ay)/floorAspect);
    const dx=(ay-by)*r/floorAspect, dy=(bx-ax)*r*floorAspect;
    p.paint.path([[x-dx,y-dy],[x+dx,y+dy]],'#d2ecff52',2.4*z);
  }
}

function hall(p:Layer, stage:number, layer:'ground'|'front') {
  const e=p.view.expansion, key=layer+stage;
  if (!e) return p.layer(key);
  // Uncover the added right wing first. Later halls open from the centre.
  // Both floor plates remain at their baked world scale throughout the move.
  const t=ease((e.progress-.06)/.76);
  if (t<1) p.layer(layer+e.from,1-ease((t-.42)/.58));
  if (t<=0) return;
  if (t>=1) return p.layer(key);
  const [cx,,width]=p.paint.entry('works/ground'+stage).world!;
  const left=cx-width/2, right=cx+width/2;
  const a=stage===1 ? left : mix(cx,left,t);
  const b=mix(stage===1?left:cx,right,t);
  const [x]=screen(p.view,a,0),[end]=screen(p.view,b,0);
  p.paint.reveal([[x,94],[end,94],[end,p.view.bottom],[x,p.view.bottom]],0,
    inside=>new Layer(inside,p.view).layer(key));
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
    // Keep the roller on the 30° belt edge while the slide pivots at its mouth.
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
    if(blend>.5 || stage===1)treads(p,beltPath(stage,s),scene.beltTravel[s]);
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
function opening(p:Layer,x:number,y:number,time:number) {
  cast(p,'popper',x-49,y+170,180,p.height('popper',180));
  shadow(p,x-204,y+137,203);
  p.image('timber',x-294,y+12,150);
  p.image('plan',x-217,y+54,178);
  shadow(p,x-49,y+173,235);
  p.image('footprint'+benchTurn(0,0),x-18,y+183,350,270);
  p.image('selection',x-49,y+115,340,142,0,false,.9);
  p.image(benchKey(0,benchTurn(0,0)),x-49,y+113,282,255);
  p.image('drive0',x+14,y+70,76);
  shadow(p,x-49,y+97,139);
  p.image('popper',x-49,y-2,180);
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

function mixer(p:Layer,id:number,speed:number,x:number,top:number,w:number,h:number,turn:number,flip:boolean) {
  const [bx,by,fx,fy]=id===0 ? (speed>=4?[.44,.48,.8,.61]:[.42,.46,.72,.62]) :
    mixers[flavour(id)][Math.floor(speed/2)];
  const dir=flip?-1:1;
  const cx=x+dir*w*(bx-.5), cy=top+h*by;
  const ax=x+dir*w*(fx-.5), ay=top+h*fy, diameter=Math.min(w,h)*.33;
  const angle=turn*tau;
  p.image('flywheel',ax,ay,diameter,diameter,angle);
  if (p.view.scale>.54) {
    if(id>=2 && id<=4 && Math.floor(speed/2)===2) {
      // Bolts follow the tilted elliptical lip of each open drum.
      const x0=x-dir*w*(id===2 ? .19 : id===3 ? .17 : .05), y0=top+h*(id===4 ? .45 : .55);
      for(let i=0;i<5;i++){
        const a=i*tau/5+angle, u=w*.234*Math.cos(a), v=h*.30*Math.sin(a);
        p.image('stud',x0+dir*(u*.93-v*.37),y0+u*.37+v*.93,i===0?12:8);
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
  // The seal finishes at the jaws. The warehouse door and count confirm receipt.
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

function machineBody(p:Layer,scene:Scenery,{id,x,y,pending}:Station) {
  const {motion,factory,view}=scene;
  const {speed}=factory.state.units[id];
  const pose=motion.pose(id,speed);
  const displayed=pose?.speed ?? speed;
  const deluxe=deluxeEquipment(id,displayed);
  const key=machineModel(id,displayed);
  const kick=motion.impulse(id);
  const scale=depthScale(y);
  const turn=benchTurn(factory.state.stage,id), frame=benchFrame(turn);
  const flip=housingFlip(id,turn);
  const width=((id<2||id>=14) && !deluxe ? 149 : 164)*scale;
  const projected=width*Math.min(1,159*scale/p.height(key,width))*(pose?.scale??1);
  const w=projected*(.63+.37*frame.cos), h=p.height(key,projected);
  const e=view.expansion;
  const lift=(pose?.lift??0)+(e && e.to===3 && id!==7 && id!==13 ? 28*Math.sin(Math.PI*e.progress) : 0);
  // The housing stands on the inset deck. At an oblique view the drive
  // moves towards its discharge port while the legs remain fixed.
  const [mx,my]=frame.point(0,12,61);
  const foot=y+my*scale-lift+kick*5;
  const motor=x+mx*scale;
  return {x,y,id,pending,pose,displayed,deluxe,key,kick,scale,w,h,foot,lift,motor,turn,flip};
}

type Body = ReturnType<typeof machineBody>;

function motorCast(p:Layer,b:Body,receiver:number) {
  const {key,motor,y,scale,w,h,lift,flip}=b;
  cast(p,key,motor,y+94*scale-receiver,w,h,lift+70*scale-receiver,flip,receiver ? .52 : .33);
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
  const {key,motor:x,y,id,pending,scale,w,h,foot,pose,displayed:speed,deluxe,kick,lift,turn,flip}=b;
  const {job}=factory.state.units[id];
  const side=seriesOf(id), active=job && job.progress<1;
  const top=foot-h;
  p.image(benchKey(side,turn,deluxe),b.x,y+52*scale,226*scale,204*scale);
  if(!view.expansion)tableShade(p,b,bodies);
  if(ramp && !ramp.forward && opacity>0){
    // Seat the rear roller in a collar that straddles the side of the deck.
    // The housing hides the inboard half, leaving its bearing visible.
    const {sx,sy}=ramp;
    p.image('pipeFlange',sx,sy,48*scale,34*scale,0,false,opacity);
  }
  if(turn && !pending){
    const dir=-Math.sign(turn);
    const [u,v]=benchFrame(turn).point(dir*54,-14,70);
    const size=48+14*Math.abs(benchFrame(turn).sin);
    p.image('drive'+side,b.x+u*scale,y+(v-size*.52)*scale,size*scale,undefined,0,dir<0);
  }
  p.image('shadow',x+2,y+33*scale,w*1.09,46*scale,0,false,1-lift/100);
  for(const side of [-1,1])p.image('shadow',x+side*w*.29,foot+lift-4*scale,
    w*.47,19*scale,0,false,1-lift/78);
  if(pending) {
    p.image('selection',x,y+58,234,84,0,false,.86);
    p.image(key,x,foot-h/2,w,h,0,flip,.82);
    p.image('plan',x-63,y+30,83);
    return;
  }
  const e=view.expansion;
  p.image(key,x,top+h/2,w,h,0,flip);
  if(ramp?.forward)chute(p,ramp,opacity);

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
  const trayX=ramp?.sx??x, trayY=(ramp?.sy??foot)-cargoHeight;
  if(id>=14){
    const age=packing.packed(id,time);
    if(active || age!==undefined)pack(p,id,x,top,w,h,cycle,age);
  } else if(active) {
    if(side)press(p,id,speed,x,top,w,h,cycle,kick);
    else {
      mixer(p,id,speed,x,top,w,h,(motion.turns[id]+id*.147)%1,flip);
      if(view.scale>.54)steam(p,x+(flip?-1:1)*w*.25,top+h*.18,time*.72+id*.19);
    }
    if(cycle>.82 && job && !e) {
      const t=ease((cycle-.82)/.18);
      const size=51*t;
      if(id<2)p.image(id?'plainRice':'plainPopcorn',x,foot-11*t,size,size);
      else if(ramp?.receiver) {
        const rise=19*(1-t);
        parcel(p,job.id,job.rank,trayX+Math.tan(ramp.angle)*rise,trayY-rise,size*scale);
      }
      else if(ramp?.forward)parcel(p,job.id,job.rank,mix(x,trayX,t),trayY-19*(1-t),size*scale,Math.sin(Math.PI*t)*(side?8:18));
      else parcel(p,job.id,job.rank,trayX,trayY,size*scale);
    }
  } else if(job && id>=2) {
    // Nothing leaves the tray until the scheduler grants the junction.
    parcel(p,id,job.rank,trayX,trayY,51*scale);
    const lampX=x-w*.32, lampY=top+h*.16;
    const light=Math.pow(.5+.5*Math.cos(time*4.3),3);
    p.image('beacon',lampX,lampY,39);
    p.image('warmth',lampX,lampY-5,61,61,0,false,.09+light*.86);
  }
}

// The tower's feet sit on the inner floor. Keep the wheel, exhaust and
// shadow attached to that pivot during the last expansion and while zooming.
function powerTower(p:Layer,time:number,alpha:number) {
  const y=ringCenter-22;
  const rise=42*(1-alpha);
  p.image('powerTower',0,y-145+rise,400,440,0,false,alpha);
  // Each frame is projected onto the sloping front wall. Rotating a flat
  // sprite would also rotate its apparent tilt and make the axle wobble.
  const [px,py]=screen(p.view,-63,y-91+rise), size=74*p.view.scale;
  if(visible(p.view,px,py,size,size)) {
    const key='works/towerWheel', [,,width,cell]=p.paint.entry(key).rect;
    const frame=Math.floor(time*12)%(width/cell);
    p.paint.image(key,px,py,size,size,alpha,0,false,undefined,[frame*cell,0,cell,cell]);
  }
  steam(p,123,y-263+rise,time*.59,alpha);
  steam(p,-126,y-260+rise,time*.68+.44,alpha);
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
  p.layer('horizon',1,.22);
  p.layer('meadow',1,.062);
  const {stage}=factory.state;
  hall(p,stage,'ground');
  const tower=stage===3 ? ease(((view.expansion?.progress??1)-.34)/.48) : 0;
  const bodies:(Body|undefined)[]=[];
  for(const st of stations)
    if(st.id<18 && !(st.pending && st.id===0))bodies[st.id]=machineBody(p,scene,st);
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
  for(const {id,x,y,pending} of stations) {
    if(id>=18)warehouse(p,scene,id,false);
    else if(pending && id===0)opening(p,x,y,time);
    else if(visible(view,...screen(view,x,y),316*view.scale,480*view.scale))
      equipment(p,scene,bodies[id]!,bodies,opacity,ramps[id]);
  }
  // Draw the queue above its entry rollers, including after it stops.
  for(const [id,rank,x,y,size] of overRollers)food(p,id,rank,x,y,size);
  for(const draw of front)draw();
  windowLight(p,stage);
  hall(p,stage,'front');
  paint.image('works/vignette',375,(view.bottom+94)/2,750,view.bottom-94);
}

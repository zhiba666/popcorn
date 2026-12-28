import { badgeHeight, badgeTop, badgeWidth, buildAt, controlsAt, expansionSeconds, FactoryCamera, limit, ringBayReady, screen, stations, storePlacement } from './FactoryMap';
import type { Scenery, Station, View } from './FactoryMap';
import { drawPanel } from './FactoryPanel';
import type { Panel, Slide } from './FactoryPanel';
import type { Game } from '../Game';
import type { PackingFeedback } from './PackingFeedback';
import { recipe } from './Factory';
import type { Factory } from './Factory';
import { factoryGoodsArt as goodsArt, machineIcon, supplyIcon } from '../Paint';
import { machineNames } from '../Config';
import type { Paint } from '../Paint';
import type { GameCue } from '../SoundDesign';
import { dismissPage, dismissSeconds, finish, action, ivory, cocoa, leaf, meter as drawMeter } from '../Ui';
import type { Hit } from '../Ui';
import { basicFloor } from './FactoryFloor';
import { depthScale, seriesOf, storeModel } from './WorkshopLayout';
import { WorkshopMotion } from './WorkshopMotion';

type Controls = {
    hit: Hit;
    machine?: (id:number,x:number,y:number,w:number,h:number,open:()=>void)=>void;
    holding?: { id: number; progress: number };
    closePressed?: boolean;
    slide?: Slide;
    cue?(event: GameCue, variant?: number): void;
    construct: (id:number) => void;
    feedback: (message: string) => void;
    visitFarm?: () => void;
    locate?: (product:number) => void;
};

type Shortage = { ingredient:number; iconOnly:boolean };

// One label per shortage. Corn and rice share a warning with the downstream
// machines waiting for plain popcorn and rice cakes, respectively.
function shortages(factory:Factory,slots:Station[],view:View,compact:boolean) {
    const {units,supplies}=factory.state;
    const alerts:Shortage[]=[], leaders:{id:number; priority:number}[]=[];
    for(const st of slots) {
        const {id}=st;
        if(st.pending || id>=14 || units[id].job)continue;
        const ingredient=recipe(id).find(i=>supplies[i]===0);
        if(ingredient===undefined)continue;
        alerts[id]={ingredient,iconOnly:false};
        if(!compact)continue;

        // Panning the source off screen must leave a legible warning in view.
        const [x,y]=screen(view,st.x,st.y);
        const edge=badgeWidth(view.scale)/2;
        const top=frontWarning(view.stage,st) ? y+52*view.scale : badgeTop(y,view.scale,view.stage);
        const visible=x>=edge && x<=750-edge && top>=view.top && top+badgeHeight(view.scale)<=view.bottom;
        const source=ingredient<2 ? ingredient+8 : ingredient;
        const previous=leaders[source];
        // The scene is in depth order. Prefer the base machine regardless of
        // draw order, then a stable station id when the base is still running.
        const priority=visible ? id : id+units.length;
        if(!previous || priority<previous.priority) {
            if(previous)alerts[previous.id].iconOnly=true;
            leaders[source]={id,priority};
        } else alerts[id].iconOnly=true;
    }
    return alerts;
}

// The press at the inside bend sits immediately in front of the rice packer.
// Put its indicator on the bench just as we do on the near half of the ring.
function frontWarning(stage:number,st:Station) {
    return stage===3 ? st.id===6 || st.id===7 || (st.id>=9 && st.id<14) : st.id===11;
}

function drawStatus(p:Paint,factory:Factory,st:Station,control:ReturnType<typeof controlsAt>,z:number,bottom:number,
    alert:Shortage|undefined) {
    const {id}=st, {x:body,y,panelX,panelY,slope}=control;
    const {units}=factory.state;
    const {job,queued}=units[id];
    const packer=id>=14;
    const missing=alert?.ingredient;
    const blocked=job && job.progress>=1;
    const active=blocked ? undefined : job;
    const idle=!job && missing===undefined;
    const sizeAtDepth=z*depthScale(st.y);
    const ring=factory.state.stage===3;
    const slide=!ring && (id===2 || id===3);
    // Follow the panel slope away from the discharge. The first three
    // ramps leave through the middle, the next two through the sides.
    const shift=id>=2 && id<=4 ? -38 : id===5 || id===8 ? 66 : 0;
    // In the diamond halls the outlet occupies the front face. Use the
    // opposite short face for the readout, following its reverse slope.
    const face=Math.sign(slope);
    const overhead=!ring && id===15;
    const lampX=ring ? panelX+face*shift*sizeAtDepth
        : overhead ? body : body+face*68*z;
    const lampY=ring ? panelY+(lampX-panelX)*slope
        : overhead ? y-133*z : y+90*z-(lampX-body-face*28*z)*slope;
    const overview=z<.82;
    if(slide && active) {
        // The free bay beside a slide only has room for the count and meter.
        const w=limit(33*z,20,54), h=limit(20*z,16,34);
        const left=lampX-w/2, top=lampY-h/2;
        if(left+w<=0 || left>=750 || top+h<=94 || top>=bottom)return;
        const rim=h/16;
        if (p.image) p.image('cocoa',lampX,lampY,w+2*rim,h+2*rim,1,0,false,[34,34,4*rim]);
        else p.box(left,top,w,h,2.5*rim,'#492616');
        p.text(String(queued+1),lampX,lampY-rim,Math.max(11,h*.54),ivory,true,'center',w-3*rim);
        const bar=w-6*rim;
        drawMeter(p,left+3*rim,top+h-4*rim,bar,active.progress,2*rim);
        return;
    }
    if(idle && (overview || slide) && p.workshopArt) {
        const d=limit(29*sizeAtDepth,15,22);
        if(lampX+d>0 && lampX-d<750 && lampY+d>94 && lampY-d<bottom) {
            p.workshopArt('badgeIdle',lampX,lampY,d*1.12,d);
            p.workshopArt(packer?'idleParcel':'hopper',lampX,lampY,d*.81,d*.81);
        }
        return;
    }
    // Only faults need to stand above the housing. On the lower arc the
    // belt passes immediately behind it, so its warning stays on the bench.
    const lowerArc=frontWarning(factory.state.stage,st);
    if(alert?.iconOnly) {
        const d=limit(55*z,23,30);
        const x=lowerArc ? lampX : body+control.signShift;
        const cy=lowerArc ? lampY : badgeTop(y,z,factory.state.stage)+badgeHeight(z)/2;
        if(x+d/2<=0 || x-d/2>=750 || cy+d/2<=94 || cy-d/2>=bottom)return;
        // A dark enamel inset keeps pale kernels legible against the windows.
        if (p.workshopArt) p.workshopArt('pinSupply',x,cy+d*.095,d*1.24,d*1.44);
        else p.box(x-d/2,cy-d*.46,d,d,d/2,'#602606');
        supplyIcon(p,alert.ingredient,x,cy,d*.9);
        return;
    }
    const fault=blocked || missing!==undefined;
    const meter=overview && active && (packer || id<2);
    const mounted=!fault || lowerArc;
    const h=fault ? badgeHeight(z) : limit(31*sizeAtDepth,18,39);
    const minWidth=meter ? 28 : idle || !overview ? 52 : queued>=99 ? 36 : 30;
    const w=fault ? badgeWidth(z) : limit(66*sizeAtDepth,minWidth,94);
    const x=mounted ? lampX : body+control.signShift;
    const left=x-w/2, top=mounted ? lampY-h/2 : badgeTop(y,z,factory.state.stage), cy=top+h*.48;
    const d=limit(18*sizeAtDepth,9,21);
    if(!mounted && lampX+d>0 && lampX-d<750 && lampY+d>94 && lampY-d<bottom) {
        if (p.image) p.image(blocked?'uiAlert':'uiAmber',lampX,lampY,d*1.17,d*1.17);
        else p.box(lampX-d*.5,lampY-d*.5,d,d,d*.5,blocked?'#d62517':'#f46c06');
    }
    if(left+w<=0 || left>=750 || top+h<=94 || top>=bottom)return;
    const skin=blocked?'badgeBlocked':missing!==undefined?'badgeMissing':idle?'badgeReady':
        seriesOf(id)?'badgeRice':'badgeCorn';
    const label=blocked?'堵塞':missing!==undefined?'缺料':idle?(packer?'待机':'待填料'):
        packer?'包装':id<2?'自动':String(queued+1);
    const refill=idle && !packer;
    const textOnly=refill && (w<75 || !p.workshopArt);
    const ix=left+w*(refill ? .18 : .211);
    if (textOnly && p.image) p.image('custard',x,top+h/2,w,h,1,0,false,[34,34,h*.39]);
    else if (p.workshopArt) p.workshopArt(skin,x,top+h/2,w,h);
    else {
        p.box(left,top,w,h,h/2,cocoa);
        p.box(left+2,top+2,w-4,h-4,h/2-2,blocked?'#b8291f':missing!==undefined?'#af4609':
            idle?'#f6e2b9':seriesOf(id)?'#12544b':'#65341d');
        if(blocked)p.text('!',ix,cy,h*.66,ivory);
    }
    if(active)goodsArt(p,active.id,active.rank,ix,cy,h*.76);
    else if(missing!==undefined)supplyIcon(p,missing,ix,cy,h*.76);
    else if(idle&&packer) {
        if(p.workshopArt)p.workshopArt('idleParcel',ix,cy,h*.72,h*.72);
        else p.art('icons',7,ix,cy,h*.75);
    } else if(refill&&!textOnly)p.workshopArt?.('hopper',ix,cy,h*.65,h*.65);

    const tx=left+w*(textOnly ? .09 : refill ? .32 : idle ? .38 : .42);
    const tw=left+w*(idle ? .91 : .93)-tx;
    const size=active ? Math.max(13,h*.46) : Math.max(fault ? 17 : 14,h*(refill&&!textOnly ? .42 : .5));
    if(!meter)p.text(label,tx+tw/2,active ? top+h*.4 : cy,size,idle?cocoa:ivory,true,'center',tw);
    if(active) {
        // Keep the ends of the fill inside the recessed meter, even at overview scale.
        const px=left+w*108/256, py=top+h*(meter ? .36 : 78/112), width=w*127/256, height=h*(meter ? .29 : 13/112);
        drawMeter(p,px,py,width,active.progress,height);
    }
}

export class FactoryRoom {
    readonly camera=new FactoryCamera();
    private card?: Panel;
    private closing?: { card: Panel; elapsed: number; shown: number };
    get dismissing() { return !!this.closing; }
    clearDismissal() { this.closing = undefined; }
    private panelAge = 0;
    private readonly displayed: number[] = [];
    private readonly receivedAt: number[] = [];
    private unveilAt = 0;
    get panel() { return this.card; }
    set panel(value: Panel | undefined) {
        this.clearDismissal();
        if (value !== this.card) {
            this.panelAge = this.unveilAt = 0;
            this.displayed.length = this.receivedAt.length = 0;
        }
        this.card = value;
    }
    readonly motion=new WorkshopMotion();
    private readonly beltTravel=[0,0];
    private destination?:number;
    private lastFactory?:Factory;
    private lastStage=-1;
    private entering=false;
    private compactAlerts=false;

    enter(bottom:number,g:Game) {
        this.camera.enter(bottom,g.factory.state.stage,g.blueprint);
        this.entering=true;
        this.compactAlerts=false;
        this.destination=undefined;
        this.panel=undefined;
        this.motion.clear();
        this.beltTravel.fill(0);
    }

    // An order may require two builds, e.g. the rice base and then the first rice cake.
    // The last rectangular hall has no position for machine 7 until the player builds it.
    focus(g:Game,id:number,bottom:number) {
        if(!Number.isInteger(id)||id<0||id>=20)return false;
        const {open,stage}=g.supply.state;
        const built=id>=18||open[id];
        const slot=built?id:g.blueprint;
        if(slot===undefined)return false;
        this.entering=false;
        this.panel=built?{id}:undefined;
        this.destination=built?undefined:id;
        if(slot===7&&stage===2)this.camera.reset();
        else this.camera.focus(bottom,stage,slot,!built);
        return true;
    }

    // Only track the open store. Reopening it must not replay everything
    // produced while the player was visiting the other rooms.
    private observeStore(factory: Factory, raw: boolean) {
        const { supplies, stock } = factory.state;
        const end = raw ? supplies.length : stock.length;
        for (let id = raw ? 0 : 2; id < end; id++) {
            const quantity = raw ? supplies[id] : stock[id][0];
            const before = this.displayed[id];
            if (before !== undefined && quantity > before &&
                this.panelAge - (this.receivedAt[id] ?? -1) > .36) this.receivedAt[id] = this.panelAge;
            if (!quantity && before) this.receivedAt[id] = -1;
            this.displayed[id] = quantity;
        }
    }

    // Integrate distance so the moving ribs also stop while paused.
    advance(factory:Factory,dt:number,speed:number) {
        if (this.closing && (this.closing.elapsed += dt) >= dismissSeconds) this.clearDismissal();
        if (this.card) {
            this.panelAge += dt;
            if (this.card.id >= 18) this.observeStore(factory, this.card.id === 18);
            const event = this.card.activity;
            if (event && (event.age += dt) >= .61) this.card.activity = undefined;
        }
        this.camera.advance(dt);
        this.motion.advance(factory,dt,speed);
        for(let i=0;i<2;i++)if(factory.state.open[16+i])
            this.beltTravel[i]+=factory.rate(16+i)*dt*speed;
    }

    // Called before drawing, including the first frame back from the board.
    previousStage(factory: Factory) {
        if (this.entering)
            return this.lastFactory === factory && factory.state.stage === this.lastStage + 1
                ? this.lastStage : undefined;
        return this.camera.transitionFrom;
    }

    draw(p:Paint,g:Game,time:number,bottom:number,packing:PackingFeedback,controls:Controls) {
        const factory=g.factory, {stage}=factory.state;
        // The first two hall extensions unlock on the board at the start of a day.
        // Don't replay them for a new save or override an order's camera target.
        const previous = this.previousStage(factory);
        if (this.entering && previous !== undefined) this.camera.expand(bottom, previous, stage);
        this.entering=false;
        this.lastFactory=factory;
        this.lastStage=stage;
        const view=this.camera.view(bottom,stage);
        const pending=g.blueprint, missing=g.missingField;
        const construct=()=>{
            if(pending===undefined || pending!==g.blueprint)return;
            const packer=pending<8?14:15, newLine=pending>=2 && !factory.state.open[packer];
            controls.construct(pending);
            if(!factory.state.open[pending])return;
            const expanded=stage!==factory.state.stage;
            if(expanded){
                this.camera.expand(bottom,stage,factory.state.stage);
                this.lastStage=factory.state.stage;
            }
            this.motion.install(pending,'build',0,expanded ? ringBayReady*expansionSeconds : 0);
            if(newLine)this.motion.install(packer,'build');
            const goal=this.destination;
            if(goal!==undefined && !expanded && this.focus(g,goal,bottom))return;
            this.panel={id:pending};
            // Let the installed machine touch down in view. An explicit
            // order destination above takes the direct route to its controls.
            this.unveilAt=expanded ? expansionSeconds : .48;
            this.destination=undefined;
        };
        const openPanel=(id:number)=>{
            this.panel={id};
            controls.cue?.('open');
        };
        // No future sites on screen until their shape and construction rights are unlocked.
        // A new blueprint can unlock on this very frame. Show its ghost only
        // after the current machine's arrival card has been dismissed.
        let slots=stations(factory,missing || this.unveilAt ? undefined : pending,view.expansion);
        if(view.expansion?.to===3 && view.expansion.progress<ringBayReady)
            slots=slots.filter(st=>st.id!==7 && st.id!==13);
        // Separate the pinch thresholds so small finger movements do not
        // alternate between icons and full signs at the overview boundary.
        this.compactAlerts=view.scale<(this.compactAlerts ? .58 : .55);
        const alerts=shortages(factory,slots,view,this.compactAlerts);
        const scene:Scenery={view,factory,time,stations:slots,motion:this.motion,packing,beltTravel:this.beltTravel};
        p.clip(0,94,750,bottom-94,paint=>{
            if (paint.workshop) paint.workshop(scene); else basicFloor(paint,scene);
            // The mask clips pixels, but touch handlers also need the same bounds.
            const hit=(x:number,y:number,w:number,h:number,run:()=>void,machine?:number)=>{
                const l=Math.max(0,x),t=Math.max(94,y);
                const r=Math.min(750,x+w),b=Math.min(bottom,y+h);
                if(this.panel || r<=l || b<=t)return;
                if(machine!==undefined && controls.machine)controls.machine(machine,l,t,r-l,b-t,run);
                else controls.hit(l,t,r-l,b-t,run);
            };
            const z=view.scale;
            let buildButton:(()=>void)|undefined;
            // Draw the newest gesture over the housings, independent of their depth order.
            const holding = controls.holding && controls.holding.progress > .4 ? controls.holding : undefined;
            const target = holding?.id ?? this.motion.lastTap;
            let feedback:(()=>void)|undefined;
            for (const st of slots) {
                const {id}=st;
                const control=controlsAt(view,st);
                const {x,y,w,bodyTop,bodyBottom}=control;
                if(id>=18) {
                    const {cy,top,height,signW,signH}=storePlacement(view,stage,id);
                    const open=()=>openPanel(id);
                    hit(x-height/2,top,height,height,open);
                    if(x+signW/2<0 || x-signW/2>750 || cy+signH/2<94 || cy-signH/2>bottom)continue;
                    if(paint.workshopArt)paint.workshopArt(storeModel(id)+'Sign',x,cy,signW,signH);
                    else finish(paint,'rail',x-signW/2,cy-signH/2,signW,signH,10);
                    paint.text(id===18?'公共库存':'成品库存',x,cy-signH*.035,limit(23*z,14,25),ivory,true,'center',signW*.77);
                    hit(x-signW/2,cy-signH/2,signW,signH,open);
                    continue;
                }
                if(st.pending) {
                    if (id===0) {
                        const bw=limit(200*z,98,192),bh=limit(64*z,40,62);
                        hit(x-370*z,y-104*z,454*z,309*z,construct);
                        const bx=x-130*z-bw/2,by=y+165*z-bh/2;
                        if(bx+bw>0 && bx<750 && by+bh>94 && by<bottom)
                            action(paint,'建造',bx,by,bw,bh,'mint',limit(32*z,20,32));
                    } else {
                        const b=buildAt(st,x,y,z);
                        hit(x-w*.64,y-w*.55,w*1.28,w*1.24,construct);
                        if(b.x+b.w>0 && b.x<750 && b.y+b.h>94 && b.y<bottom)
                            buildButton=()=>{
                                action(paint,'建造',b.x,b.y,b.w,b.h,'mint',limit(29*z,18,27));
                                hit(b.x,b.y,b.w,b.h,construct);
                            };
                    }
                    continue;
                }
                drawStatus(paint,factory,st,control,z,bottom,alerts[id]);
                hit(x-w/2,bodyTop,w,bodyBottom-bodyTop,()=>openPanel(id),id);
                if (id !== target || bodyBottom < 94 || bodyTop > bottom || x < -w / 2 || x > 750 + w / 2) continue;
                const pulse = this.motion.impulse(id);
                if (holding || pulse > 0) feedback = () => {
                    const cx = limit(x, 66, 684);
                    const cy = limit(bodyTop - (holding ? 52 : 36 + (1 - pulse) * 22), 128, bottom - 32);
                    if (holding) {
                        paint.workshopArt?.('hopper', cx, cy - 6, 43, 43);
                        drawMeter(paint, cx - 53, cy + 19, 106, holding.progress, 14, 'Gold');
                    } else {
                        if (paint.image) paint.image('jade', cx, cy, 110, 48, 1, 0, false, [34,34,17]);
                        else paint.box(cx-55,cy-24,110,48,18,leaf);
                        paint.text('+' + Math.round(factory.clickRate(id)*100) + '%', cx, cy-1, 25, ivory);
                    }
                };
            }
            feedback?.();
            buildButton?.();
            packing.draw(paint,stage,view,time);
        });
        if(this.panel) {
            const close=()=>{this.panel=undefined;};
            const current=this.panel.id;
            const dismiss = () => {
                const card = this.panel, shown = this.panelAge;
                const visible = !this.unveilAt || shown >= this.unveilAt + .26;
                close();
                if (card && visible) this.closing = { card, shown, elapsed: 0 };
                controls.cue?.('close');
            };
            drawPanel(p,g,this.panel,bottom,controls.hit,dismiss,controls.feedback,{
                age:this.panelAge, receivedAt:this.receivedAt, closePressed:controls.closePressed,
                unveilAt:this.unveilAt,
                reveal:()=>{this.panelAge=this.unveilAt+.27;},
                slide:controls.slide, motion:this.motion, cue:controls.cue,
                focus:id=>{
                    if(!this.focus(g,id,bottom))return controls.cue?.('denied');
                    if(this.panel&&id<2)this.panel.returnTo=current;
                    controls.cue?.('select');
                },
                visitFarm:controls.visitFarm&&(()=>{close();controls.visitFarm!();}),
                locate:controls.locate&&(product=>{close();controls.locate!(product);}),
            });
        } else if(pending!==undefined) {
            const y=bottom-134;
            finish(p,'paper',56,y,638,112,24);
            machineIcon(p,pending,124,y+55,78);
            p.text(machineNames[pending],180,y+39,28,cocoa,true,'left',275);
            const detail=missing?'先开放'+missing:g.freeBuild?'开局设备':stage===2&&pending===7?'建造后扩建圆形厂房':'蓝图 × 1';
            const glyph=missing?'uiLeaf':g.freeBuild?'uiHammer':'uiBlueprint';
            const swing=g.freeBuild&&!missing ? -.36*Math.max(0,Math.sin(time*3.8))**4 : 0;
            p.image?.(glyph,197,y+77,36,36,1,swing);
            p.text(detail,p.image?220:181,y+77,22,leaf,true,'left',p.image?243:278);
            controls.hit(56,y,638,112,()=>{});
            if(missing) {
                action(p,'前往农庄',473,y+18,196,73,'gold',27);
                controls.hit(473,y+12,196,88,controls.visitFarm ?? (()=>controls.feedback(detail)));
            } else {
                action(p,g.freeBuild?'免费建造':'使用蓝图',473,y+18,196,73,'mint',27);
                controls.hit(473,y+12,196,88,construct);
            }
        }
        const old = this.closing;
        if (old) dismissPage(p, old.elapsed, drop => {
            // Closing panels have neither gesture targets nor slide handlers.
            const noop = () => {};
            drawPanel(p, g, old.card, bottom, noop, noop, noop, {
                age: old.shown + old.elapsed, motion: this.motion, drop, focus: noop,
                visitFarm: controls.visitFarm && noop, locate: controls.locate && noop,
            });
        });
    }
}

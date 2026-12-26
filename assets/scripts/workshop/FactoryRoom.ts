import { badgeHeight, badgeTop, badgeWidth, buildAt, controlsAt, expansionSeconds, FactoryCamera, limit, ringBayReady, stations, storePlacement } from './FactoryMap';
import type { Scenery, Station } from './FactoryMap';
import { drawPanel } from './FactoryPanel';
import type { Panel } from './FactoryPanel';
import type { Game } from '../Game';
import type { PackingFeedback } from './PackingFeedback';
import { recipe } from './Factory';
import type { Factory } from './Factory';
import { factoryGoodsArt as goodsArt, machineIcon, supplyIcon } from '../Paint';
import { machineNames } from '../Config';
import type { Effect, Paint } from '../Paint';
import { finish, action, ivory, cocoa, leaf } from '../Ui';
import type { Hit } from '../Ui';
import { basicFloor } from './FactoryFloor';
import { location, seriesOf, storeModel } from './WorkshopLayout';
import { WorkshopMotion } from './WorkshopMotion';

type Controls = {
    hit: Hit;
    construct: (id:number) => void;
    feedback: (message:string,effect?:Effect) => void;
    visitFarm?: () => void;
    locate?: (product:number) => void;
};

function drawStatus(p:Paint,factory:Factory,id:number,x:number,y:number,z:number) {
    const {units,supplies}=factory.state;
    const {job,queued}=units[id];
    const packer=id>=14;
    // An idle machine can be refilled if every ingredient is still in public stock.
    const missing=!job&&!packer ? recipe(id).find(i=>supplies[i]===0) : undefined;
    const blocked=job && job.progress>=1;
    const active=blocked ? undefined : job;
    const idle=!job && missing===undefined;
    const skin=blocked?'badgeBlocked':missing!==undefined?'badgeMissing':idle?'badgeIdle':
        seriesOf(id)?'badgeRice':'badgeCorn';
    const label=blocked?'堵塞':missing!==undefined?'缺料':idle?(packer?'待机':'待填料'):
        packer?'包装':String(queued);
    const h=badgeHeight(z), w=badgeWidth(z);
    const left=x-w/2, top=badgeTop(y,z), cy=top+h*.48;
    // At overview scale, give the three-character refill state the entire plate.
    const refill=idle && !packer;
    const textOnly=refill && (w<96 || !p.workshopArt);
    const ix=left+w*(refill ? .18 : .211);
    if (p.workshopArt) p.workshopArt(skin,x,top+h/2,w,h);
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
        else p.art('icons',15,ix,cy,h*.75);
    } else if(refill&&!textOnly)p.workshopArt?.('hopper',ix,cy,h*.65,h*.65);

    const tx=left+w*(textOnly ? .09 : refill ? .32 : idle ? .38 : .42);
    const tw=left+w*(idle ? .85 : .93)-tx;
    const size=active ? Math.max(15,h*.46) : Math.max(16,h*(refill&&!textOnly ? .42 : .5));
    p.text(label,tx+tw/2,active ? top+h*.4 : cy,size,idle?cocoa:ivory,true,'center',tw);
    if(active) {
        // Keep the ends of the fill inside the recessed meter, even at overview scale.
        const px=left+w*112/256, py=top+h*78/112, width=w*120/256, height=h*10/112;
        const fill=width*active.progress, r=Math.min(fill,height)/2;
        if(!p.workshopArt)p.box(px,py,width,height,height/2,'#241611');
        if(fill>0)p.box(px,py,fill,height,r,'#53e89b');
        if(fill>height)p.box(px+r,py,fill-height,height*.4,height*.2,'#d3ffb9');
    }
}

export class FactoryRoom {
    readonly camera=new FactoryCamera();
    panel?:Panel;
    readonly motion=new WorkshopMotion();
    private readonly beltTravel=[0,0];
    private destination?:number;
    private lastFactory?:Factory;
    private lastStage=-1;
    private entering=false;

    enter(_bottom:number) {
        this.camera.enter();
        this.entering=true;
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
        if(slot===7&&stage===2)this.camera.enter();
        else this.camera.focus(bottom,stage,slot);
        return true;
    }

    // Integrate distance, not time times the latest speed. Upgrades then
    // leave the moving ribs in place and the pause menu stops them too.
    advance(factory:Factory,dt:number,speed:number) {
        this.camera.advance(dt);
        this.motion.advance(factory,dt,speed);
        for(let i=0;i<2;i++)if(factory.state.open[16+i])
            this.beltTravel[i]+=factory.rate(16+i)*dt*speed;
    }

    draw(p:Paint,g:Game,time:number,bottom:number,packing:PackingFeedback,controls:Controls) {
        const factory=g.factory, {stage}=factory.state;
        // The first two hall extensions unlock on the board at the start of a day.
        // Don't replay them for a new save or override an order's camera target.
        if(this.entering && this.lastFactory===factory && stage===this.lastStage+1)
            this.camera.expand(bottom,this.lastStage,stage);
        this.entering=false;
        this.lastFactory=factory;
        this.lastStage=stage;
        const view=this.camera.view(bottom,stage);
        const pending=g.blueprint;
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
            this.destination=undefined;
        };
        const boost=(id:number)=>{
            if(!packing.boost(factory,id,time))return;
            this.motion.tap(id);
            controls.feedback('');
        };
        // No future sites on screen until their shape and construction rights are unlocked.
        let slots=stations(factory,pending,view.expansion);
        if(view.expansion?.to===3 && view.expansion.progress<ringBayReady)
            slots=slots.filter(st=>st.id!==7 && st.id!==13);
        const scene:Scenery={view,factory,time,stations:slots,motion:this.motion,packing,beltTravel:this.beltTravel};
        p.clip(0,94,750,bottom-94,paint=>{
            if (paint.workshop) paint.workshop(scene); else basicFloor(paint,scene);
            // The mask clips pixels, but touch handlers also need the same bounds.
            const hit:Hit=(x,y,w,h,run)=>{
                const l=Math.max(0,x),t=Math.max(94,y);
                const r=Math.min(750,x+w),b=Math.min(bottom,y+h);
                if(!this.panel && r>l && b>t)controls.hit(l,t,r-l,b-t,run);
            };
            const z=view.scale;
            const packer=slots.find(st=>st.id===14);
            const [packerX,packerY]=packer?[packer.x,packer.y]:location(stage,14);
            const inset=stage===3 && (view.expansion?.progress ?? 1)>=.30 ? 84*z : badgeWidth(z)/2;
            const gears:{st:Station; control:ReturnType<typeof controlsAt>}[]=[];
            let buildButton:(()=>void)|undefined;
            for (const st of slots) {
                const {id}=st;
                const control=controlsAt(view,st);
                const {x,y,w,cog,gx,gy}=control;
                if(id>=18) {
                    const {cy,top,height,signW,signH}=storePlacement(view,stage,id);
                    const open=()=>{this.panel={id};};
                    hit(x-height/2,top,height,height,open);
                    if(x+signW/2<0 || x-signW/2>750 || cy+signH/2<94 || cy-signH/2>bottom)continue;
                    if(paint.workshopArt)paint.workshopArt(storeModel(id)+'Sign',x,cy,signW,signH);
                    else finish(paint,'rail',x-signW/2,cy-signH/2,signW,signH,10);
                    paint.text(id===18?'公共库存':'成品库存',x,cy-signH*.035,limit(25*z,16,26),ivory,true,'center',signW*.76);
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
                // At overview scale, lower-row labels flank the packers' labels
                // in a rectangular hall and flank the packers themselves in the ring.
                const nudge=st.y>packerY ? Math.max(0,badgeWidth(z)/2+inset+3-(Math.abs(st.x)+packerX)*z) : 0;
                const bx=x+Math.sign(st.x)*nudge+control.signShift, by=badgeTop(y,z);
                if(bx+badgeWidth(z)/2>0 && bx-badgeWidth(z)/2<750 && by+badgeHeight(z)>94 && by<bottom)
                    drawStatus(paint,factory,id,bx,y,z);
                hit(x-w/2,y-w*.52,w,w*1.03,()=>boost(id));
                if(gx+cog/2<=0 || gx-cog/2>=750 || gy+cog/2<=94 || gy-cog/2>=bottom)continue;
                gears.push({st,control});
            }
            // Keep the mounts in one graphics mesh and the enamel faces together.
            if(paint.workshopArt && paint.path)for(const {st:{upperArc},control:{x,y,gx,gy,cog}} of gears){
                const lug:[number,number][]=[
                    [x+Math.sign(gx-x)*(upperArc?50:65)*z,y+(upperArc?12:54)*z],[gx,gy]
                ];
                paint.path(lug,'#723217',cog*.51);
                paint.path(lug,'#f1af49',cog*.36);
            }
            for(const {st:{id},control:{gx:x,gy:y,cog:size,touch}} of gears) {
                hit(x-touch/2,y-touch/2,touch,touch,()=>{this.panel={id};});
                if(paint.workshopArt)paint.workshopArt(z<.65?'settingsSmall':'settings',x,y,size,size);
                else {
                    paint.box(x-size/2,y-size/2,size,size,size/2,'#fff1d2');
                    paint.text('⚙',x,y,size*.8,'#254b45');
                }
            }
            buildButton?.();
            packing.draw(paint,stage,view,time);
        });
        if(this.panel) {
            const close=()=>{this.panel=undefined;};
            const current=this.panel.id;
            drawPanel(p,g,this.panel,bottom,controls.hit,close,controls.feedback,{
                boost, motion:this.motion,
                focus:id=>{
                    if(this.focus(g,id,bottom)&&this.panel&&id<2)this.panel.returnTo=current;
                },
                visitFarm:controls.visitFarm&&(()=>{close();controls.visitFarm!();}),
                locate:controls.locate&&(product=>{close();controls.locate!(product);}),
            });
        } else if(pending!==undefined) {
            const y=bottom-134;
            finish(p,'paper',56,y,638,112,24);
            machineIcon(p,pending,124,y+55,78);
            p.text(machineNames[pending],180,y+39,28,cocoa,true,'left',275);
            const detail=g.freeBuild?'开局设备':stage===2&&pending===7?'建造后扩建圆形厂房':'蓝图 × 1';
            p.text(detail,181,y+77,22,leaf,true,'left');
            action(p,g.freeBuild?'免费建造':'使用蓝图',473,y+18,196,73,'mint',27);
            controls.hit(56,y,638,112,()=>{});
            controls.hit(473,y+12,196,88,construct);
        }
    }
}

import type { Game } from '../Game';
import { ArtTask } from '../ArtBundles';
import { clamp, jobCost } from './Farm';
import type { FarmStation, HarvestKind } from './Farm';
import { farmControl, FarmView, teamCard, teamTop, usesExtraArt } from './FarmView';
import { farmBrush } from './FarmFieldArt';
import { numberText, type Paint } from '../Paint';
import { drawGold, drawTabs, farmTabAt, goldBounds, tabTop, type MainPage } from '../ui/Navigation';
import type { Stick } from './FarmView';
import type { Drawing } from '../Decor';
import { H, W } from '../Viewport';
import type { Viewport } from '../Viewport';

type Button = MainPage | number | 'retry' | 'dismiss' | NonNullable<ReturnType<typeof farmControl>>;
interface FarmHost {
    readonly game: Game;
    sound(kind: HarvestKind | 'click'): void;
    selectPage(page: MainPage): void;
    persist(): void;
}

// A row can yield several pickups in one frame. Play one gesture at a time.
const soundInterval:Record<HarvestKind,number>={
    corn:.22, milk:.48, cane:.2, berry:.18, nut:.31, wheat:.27, cocoa:.34,
};

export class FarmScreen {
    private readonly base: ArtTask;
    private readonly extra?: ArtTask;
    progress?: number;
    readonly view=new FarmView();
    private team=false;
    private stick?:Stick;
    private keys=new Set<string>();
    private press?:Button;
    private savedAt=0;
    private lastPulse=-Infinity;
    private nextSound=0;
    active=false;
    constructor(private readonly viewport:Viewport, private readonly play:FarmHost,
        prepare:()=>Promise<void>, private readonly vibrate?:()=>void, prepareExtra?:()=>Promise<void>) {
        this.base = new ArtTask(prepare);
        if (prepareExtra) this.extra = new ArtTask(prepareExtra);
    }

    private get state() {
        if (this.base.state !== 'ready') return this.base.state;
        if (this.extra && this.extra.state !== 'ready' && this.extra.state !== 'idle' &&
            this.view.needsExtraArt(this.game.farm)) return this.extra.state;
        return 'ready';
    }
    get ready() { return this.state === 'ready'; }

    private preloadFields() {
        if (this.extra?.state === 'idle' && this.game.farm.fields.some(field => field.open && usesExtraArt(field)))
            void this.extra.load();
    }

    get teamOpen(){return this.team}
    private get height(){return H+this.viewport.extra}
    private get game(){return this.play.game}

    async enter() {
        this.active=true;
        this.cancel();
        this.team=false;
        const g=this.game;
        g.openFarmFields();
        g.farm.interruptDwell();
        g.farm.rewards.length=0;
        this.lastPulse=-Infinity;
        this.nextSound=0;
        this.savedAt=g.farm.clock;
        this.view.follow(g.farm,0);
        this.preloadFields();
        if (this.base.state === 'failed') this.progress = undefined;
        await this.base.load();
    }

    key(code:string,down:boolean) {
        if(down && this.active && this.state==='ready' && !this.team)this.keys.add(code);
        else this.keys.delete(code);
    }
    magnify(factor:number) {
        if(this.active && this.state==='ready' && !this.team && Number.isFinite(factor) && factor>0)
            this.view.magnify(factor);
    }

    tick(dt:number) {
        if(!this.active)return;
        const g=this.game,f=g.farm;
        const visible=this.state==='ready'&&!this.team&&this.press===undefined;
        const held=(key:string,arrow:string)=>Number(this.keys.has(key)||this.keys.has(arrow));
        const dx=this.stick?.dx ?? (held('d','right')-held('a','left'));
        const dy=this.stick?.dy ?? (held('s','down')-held('w','up'));
        const input=visible?f.control(dt,dx,dy,this.checkStation):undefined;
        if(input?.harvested) {
            if(f.clock>=this.nextSound) {
                const kind=f.fields[f.packArea].plot.kind;
                this.play.sound(kind);
                this.nextSound=f.clock+soundInterval[kind];
            }
            if(f.clock-this.lastPulse>.2) {
                this.vibrate?.();
                this.lastPulse=f.clock;
            }
        }
        // The player can leave the station while the last batch is still in flight.
        const arrival=f.lastArrival;
        g.advance(dt,undefined,visible);
        if(f.lastArrival!==arrival && f.lastArrival?.last)this.vibrate?.();
        this.preloadFields();
        if(input?.completed)this.complete(input.completed);
        this.view.follow(f,dt);
        if(f.clock-this.savedAt>=5){this.savedAt=f.clock;this.play.persist()}
    }

    private readonly checkStation=({area,action}:FarmStation)=>{
        const g=this.game,f=g.farm;
        if(action==='build')return g.construction(area).reason;
        if(typeof action==='number') {
            const missing=jobCost(f.fields[area],action)-g.coins;
            if(missing>0)return '还差 '+numberText(missing)+' 金币';
        }
        return '';
    };

    private complete(station:FarmStation) {
        const {area,action}=station;
        const g=this.game,f=g.farm;
        if(action==='team'){
            this.cancel();
            this.team=true;
            return;
        }
        const newHire=typeof action==='number' && jobCost(f.fields[area],action)>0;
        if((action==='build'&&!g.buildFarm(area)) || (typeof action==='number'&&!f.hire(area,action))) {
            f.say(this.checkStation(station));
            return;
        }
        if(action==='build'||newHire)this.vibrate?.();
        this.savedAt=f.clock;
        this.play.persist();
    }
    render(p:Drawing, shared:Paint=p) {
        const h=this.height, row=this.viewport.menuRow, bleed=row?.bleed||0;
        const state = this.state;
        if(state==='ready') {
            this.view.draw(p,this.game,h,bleed,this.stick,row,!this.extra || this.extra.state==='ready');
        } else {
            p.box(0,-bleed,W,h+bleed,0,'#255b45');
            const progress = this.base.state === 'loading' && this.progress !== undefined ? ' ' + this.progress + '%' : '';
            p.text(state==='failed'?'农庄加载失败':'正在打开农庄…'+progress,375,h/2-50,34,'#fff6d7');
            if(state==='failed') {
                p.box(243,h/2+12,264,82,35,'#ffda72');
                p.text('重新加载',375,h/2+53,30,'#693c1a');
            }
        }
        drawGold(shared,this.game,row);
        drawTabs(shared,{page:'farm',extra:this.viewport.extra,row,hasFarm:true});
        if(this.team)teamCard(farmBrush(p),this.game,h);
    }

    private button(x:number,y:number):Button|undefined {
        const h=this.height, f=this.game.farm;
        if(this.team) {
            const dy=y-teamTop(h)-220, slot=Math.round(dy/126);
            if(x>=500&&x<=650&&Math.abs(dy-126*slot)<54&&f.fields[f.gate]?.workers[slot])return slot;
            return 'dismiss';
        }
        const row=this.viewport.menuRow;
        if(y>=tabTop(this.viewport.extra,row) && y<=h)return farmTabAt(x)??'dismiss';
        const gold=goldBounds(this.game,row);
        if(x>=gold.x&&x<gold.x+gold.w&&y>=gold.y&&y<gold.y+gold.h)return 'dismiss';
        if(this.state==='failed'&&Math.abs(x-375)<142&&Math.abs(y-h/2-53)<52)return 'retry';
        if(this.state==='ready')return farmControl(x,y,h,row);
    }
    down(x:number,v:number) {
        const y=v*this.height/H;
        this.press=this.button(x,y);
        if(this.press==='board'||this.press==='factory')this.game.farm.interruptDwell();
        if(this.state!=='ready'||this.press!==undefined)return;
        this.stick={x,y,dx:0,dy:0};
    }
    move(x:number,v:number) {
        const a=this.stick;if(!a)return;
        const dx=x-a.x,dy=v*this.height/H-a.y,d=Math.hypot(dx,dy);
        const k=d>8?clamp((d-8)/62,0,1)/d:0;
        a.dx=dx*k;a.dy=dy*k;
    }
    up(x:number,v:number) {
        const hit=this.press;
        this.press=undefined;
        this.stick=undefined;
        this.game.farm.stop();
        if(hit===undefined||hit!==this.button(x,v*this.height/H))return;
        const f=this.game.farm;
        if(hit==='board'||hit==='factory'){
            this.hide();
            this.play.persist();
            this.active=false;
            this.play.sound('click');
            this.play.selectPage(hit);
            return;
        }
        if(hit==='farm')return;
        if(hit==='retry'){
            if(this.base.state==='failed') {this.progress=undefined;void this.base.load()}
            else if(this.extra?.state==='failed')void this.extra.load();
            return;
        }
        if(this.team) {
            if(typeof hit==='number' && f.rest(f.gate,hit))this.play.persist();
            this.team=false;
        }else if(hit!=='dismiss' && typeof hit!=='number')this.view.selectZoom(hit);
    }
    cancel(){this.keys.clear();this.press=undefined;this.stick=undefined;this.game.farm.stop()}
    hide(){this.cancel();this.game.farm.interruptDwell()}
}

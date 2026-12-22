import type { Game } from '../Game';
import { ArtTask } from '../ArtBundles';
import { clamp, hirePrice } from './Farm';
import type { FarmStation, HarvestKind } from './Farm';
import { FarmView, usesExtraArt } from './FarmView';
import { numberText, type Paint } from '../Paint';
import { drawGold, drawTabs, farmTabAt, goldBounds, goldRight, tabTop, type MainPage } from '../ui/Navigation';
import { FarmUpgrades } from './FarmUpgrades';
import { FarmTraining } from './FarmTraining';
import type { Stick } from './FarmView';
import type { Drawing } from '../Decor';
import { H, W } from '../Viewport';
import type { Viewport } from '../Viewport';

type Button = MainPage | 'retry' | 'dismiss';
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
    private upgrades?:FarmUpgrades|FarmTraining;
    private stick?:Stick;
    private keys=new Set<string>();
    private press?:Button;
    private savedAt=0;
    private deliveredCash=0;
    private lastPayment=-Infinity;
    private lastPulse=-Infinity;
    private nextSound=0;
    active=false;
    constructor(private readonly viewport:Viewport, private readonly play:FarmHost,
        prepare:()=>Promise<void>, private readonly vibrate?:()=>void, prepareExtra?:()=>Promise<void>) {
        this.base = new ArtTask(prepare);
        if (prepareExtra) this.extra = new ArtTask(prepareExtra);
    }

    get upgradeOpen(){return !!this.upgrades}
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

    private get height(){return H+this.viewport.extra}
    private get game(){return this.play.game}

    async enter() {
        this.active=true;
        this.cancel();
        const g=this.game;
        this.upgrades=undefined;
        this.lastPayment=-Infinity;
        g.farm.interruptDwell();
        g.farm.rewards.length=0;
        this.lastPulse=-Infinity;
        this.nextSound=0;
        this.savedAt=g.farm.visualClock;
        this.view.follow(g.farm,0);
        this.preloadFields();
        if (this.base.state === 'failed') this.progress = undefined;
        await this.base.load();
    }

    key(code:string,down:boolean) {
        if(down && !this.upgrades && this.active && this.state==='ready')this.keys.add(code);
        else this.keys.delete(code);
    }
    magnify(factor:number) {
        if(!this.upgrades && this.active && this.state==='ready' && Number.isFinite(factor) && factor>0)
            this.view.magnify(factor);
    }

    tick(dt:number) {
        if(!this.active)return;
        const g=this.game,f=g.farm;
        const visible=!this.upgrades&&this.state==='ready'&&this.press===undefined;
        const held=(key:string,arrow:string)=>Number(this.keys.has(key)||this.keys.has(arrow));
        const dx=this.stick?.dx ?? (held('d','right')-held('a','left'));
        const dy=this.stick?.dy ?? (held('s','down')-held('w','up'));
        const input=visible?f.control(dt,dx,dy,this.checkStation):undefined;
        if(input?.harvested) {
            if(f.visualClock>=this.nextSound) {
                const kind=f.toolKind;
                this.play.sound(kind);
                this.nextSound=f.visualClock+soundInterval[kind];
            }
            if(f.visualClock-this.lastPulse>.2) {
                this.vibrate?.();
                this.lastPulse=f.visualClock;
            }
        }
        // The player can leave the station while the last batch is still in flight.
        const arrival=f.lastArrival, before=g.cash;
        g.advance(dt,undefined,visible);
        if(g.cash>before) {
            // Combine closely spaced batches in the HUD only. Each batch is already paid.
            if(f.visualClock-this.lastPayment>.4)this.deliveredCash=0;
            this.deliveredCash+=g.cash-before;
            this.lastPayment=f.visualClock;
        }
        if(f.lastArrival!==arrival && f.lastArrival?.last)this.vibrate?.();
        this.preloadFields();
        if(input?.completed)this.complete(input.completed);
        this.view.follow(f,dt);
        if(f.visualClock-this.savedAt>=5){this.savedAt=f.visualClock;this.play.persist()}
    }

    private readonly checkStation=({action}:FarmStation)=>
        typeof action!=='number'||this.game.coins>=hirePrice[action];

    private complete(station:FarmStation) {
        const {area,action}=station;
        const f=this.game.farm;
        if(action==='build') {
            this.cancel();
            this.upgrades=new FarmUpgrades(area);
            return;
        }
        if(action==='player'||(typeof action==='number'&&f.fields[area].workers.some(w=>w.job===action))) {
            this.cancel();
            this.upgrades=new FarmTraining(area,action);
            return;
        }
        if(typeof action==='number'){
            if(!f.hire(area,action))return;
            this.vibrate?.();
        }
        this.savedAt=f.visualClock;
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
        if(this.game.farm.visualClock-this.lastPayment<1.2){
            const text='+'+numberText(this.deliveredCash);
            // The backpack occupies the left side of this row on narrow displays.
            const width=Math.min(116, Math.max(64,text.length*14+24)),x=Math.max(208,goldRight(this.game,row)-width);
            p.box(x,82,width,37,18,'#0a513f');
            p.text(text,x+width/2,100,23,'#fff6cc',true,'center',width-8);
        }
        drawTabs(shared,{page:'farm',extra:this.viewport.extra,row,hasFarm:true});
        this.upgrades?.render(p,this.game,h,bleed);
    }

    private button(x:number,y:number):Button|undefined {
        const h=this.height;
        const row=this.viewport.menuRow;
        if(y>=tabTop(this.viewport.extra,row) && y<=h)return farmTabAt(x)??'dismiss';
        const gold=goldBounds(this.game,row);
        if(x>=gold.x&&x<gold.x+gold.w&&y>=gold.y&&y<gold.y+gold.h)return 'dismiss';
        if(this.state==='failed'&&Math.abs(x-375)<142&&Math.abs(y-h/2-53)<52)return 'retry';
    }
    down(x:number,v:number) {
        const y=v*this.height/H;
        if(this.upgrades && y<tabTop(this.viewport.extra,this.viewport.menuRow))return this.upgrades.down(x,y,this.height);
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
        if(this.upgrades&&this.press===undefined) {
            const action=this.upgrades.up(x,v*this.height/H,this.height,this.game);
            if(action==='close')this.upgrades=undefined;
            if(action==='changed') {
                this.savedAt=this.game.farm.visualClock;
                this.play.persist();
            }
            return;
        }

        const hit=this.press;
        this.press=undefined;
        this.stick=undefined;
        this.game.farm.stop();
        if(hit===undefined||hit!==this.button(x,v*this.height/H))return;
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
    }
    cancel(){this.keys.clear();this.press=undefined;this.stick=undefined;this.upgrades?.cancel();this.game.farm.stop()}
    hide(){this.cancel();this.upgrades=undefined;this.game.farm.interruptDwell()}
}

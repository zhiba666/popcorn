import type { Game } from '../Game';
import type { GameCue } from '../SoundDesign';
import { ArtTask } from '../ArtBundles';
import { clamp, distance } from './Farm';
import { layout } from './FarmMap';
import { spendableCash } from './FarmGrowth';
import type { HarvestKind } from './Farm';
import { FarmView, usesExtraArt } from './FarmView';
import { numberText, type Paint } from '../Paint';
import { drawGold, drawPageIcon, drawTabs, farmTabAt, goldBounds, goldRight, tabTop, type MainPage } from '../ui/Navigation';
import { FarmUpgrades } from './FarmUpgrades';
import type { Stick } from './FarmView';
import type { Drawing } from '../Decor';
import { H, W } from '../Viewport';
import type { Viewport } from '../Viewport';

type Button = MainPage | 'retry' | 'dismiss';
interface FarmHost {
    readonly game: Game;
    cue?(event: GameCue, variant?: number): void;
    selectPage(page: MainPage): void;
    persist(): void;
}

const harvestCue: Record<HarvestKind, GameCue> = {
    corn:'reap', rice:'reap', wheat:'reap', cane:'reap',
    berry:'pluck', nut:'pluck', cocoa:'pluck', milk:'drop',
};

export class FarmScreen {
    private readonly base: ArtTask;
    private readonly extra?: ArtTask;
    progress?: number;
    sceneReady=true;
    readonly view=new FarmView();
    private upgrades?:FarmUpgrades;
    private stick?:Stick;
    private keys=new Set<string>();
    private press?:Button;
    private savedAt=0;
    private deliveredCash=0;
    private lastPayment=-Infinity;
    private lastPickup=-Infinity;
    private fundingDirty=false;
    private lastWorkPulse=-Infinity;
    active=false;
    constructor(private readonly viewport:Viewport, private readonly play:FarmHost,
        prepare:()=>Promise<void>, private readonly vibrate?:()=>void, prepareExtra?:()=>Promise<void>,
        releaseExtra?:()=>void) {
        this.base = new ArtTask(prepare);
        if (prepareExtra) this.extra = new ArtTask(prepareExtra, undefined, releaseExtra);
    }

    private get extraReady(){return !this.extra || this.extra.state==='ready'}
    get upgradeOpen(){return !!this.upgrades && !this.upgrades.closing}
    private get state() {
        if (this.base.state !== 'ready') return this.base.state;
        if (this.extra && this.extra.state !== 'ready' && this.extra.state !== 'idle' &&
            this.view.needsExtraArt(this.game.farm)) return this.extra.state;
        return 'ready';
    }
    get ready() { return this.state === 'ready'; }

    releaseFields() {
        if (!this.active) this.extra?.drop();
    }

    get loadingFields() { return this.extra?.state === 'loading'; }

    private preloadFields() {
        if (this.extra?.state !== 'idle') return;
        const farm=this.game.farm,{fields,player,cash}=farm;
        const gate=fields[1].stations.find(s=>s.action==='unlock')!;
        const approaching=this.base.state==='ready' && distance(player,gate)<360 && fields[1].canUnlock() &&
            spendableCash(cash,fields[0].line)>=(farm.price(gate)??Infinity);
        if (approaching || fields.some(field => field.open && usesExtraArt(field))) void this.extra.load();
    }

    private get height(){return H+this.viewport.extra}
    private get drawerBottom(){return tabTop(this.viewport.extra,this.viewport.menuRow)}
    private get game(){return this.play.game}

    async enter() {
        this.active=true;
        this.extra?.keep();
        this.cancel();
        const g=this.game;
        this.upgrades=undefined;
        this.lastPayment=-Infinity;
        this.lastPickup=-Infinity;
        g.farm.interruptDwell();
        g.farm.rewards.length=0;
        this.fundingDirty=false;
        this.lastWorkPulse=-Infinity;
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

    tick(dt:number) {
        if(!this.active)return;
        const g=this.game,f=g.farm;
        const interactive=!this.upgrades&&this.state==='ready'&&this.press===undefined;
        const held=(key:string,arrow:string)=>Number(this.keys.has(key)||this.keys.has(arrow));
        const dx=this.stick?.dx ?? (held('d','right')-held('a','left'));
        const dy=this.stick?.dy ?? (held('s','down')-held('w','up'));
        // Let items already in flight reach the bag while the drawer owns input.
        if(this.upgrades)f.advanceRewards(dt);
        const carried=interactive?f.pack:0;
        let remaining=dt;
        const balance=g.cash;
        const input=interactive?f.control(dt,dx,dy,left=>{
            g.advance(remaining-left,true);
            remaining=left;
        }):undefined;
        if(g.cash<balance)this.fundingDirty=true;
        if(input?.harvested)this.play.cue?.(harvestCue[f.toolKind]);
        // Only pickups use the bag sound. Deposits sound on arrival at the machine.
        else if(input && f.pack>carried){
            if(f.visualClock-this.lastPickup>.6)this.play.cue?.('load');
            this.lastPickup=f.visualClock;
        }
        const before=Math.min(balance,g.cash);
        g.advance(remaining,interactive);
        const paid=g.cash>before;
        if(paid) {
            if(distance(f.player,layout.dispatch)<W/2)this.play.cue?.('dispatch');
            // Combine closely spaced batches in the HUD only. Each batch is already paid.
            if(f.visualClock-this.lastPayment>.4)this.deliveredCash=0;
            this.deliveredCash+=g.cash-before;
            this.lastPayment=f.visualClock;
        }
        // At top speed the dock can settle 40 goods per second. Limit haptics only.
        if(input?.hit || (paid && f.atDock && f.visualClock-this.lastWorkPulse>=.2-1e-8)){
            this.lastWorkPulse=f.visualClock;
            this.vibrate?.();
        }
        if(this.upgrades?.advance(dt))this.upgrades=undefined;
        const station=input?.completed;
        if(station){
            if(station.action==='office'||(station.action==='mill'&&f.options(station).length)){
                this.cancel();
                this.upgrades=new FarmUpgrades(station);
                this.play.cue?.('open');
            }else if(f.purchase(station)){
                this.fundingDirty=false;
                const hired=station.action==='worker'||station.action==='loader';
                this.play.cue?.(hired?'enhance':'construct');
                // Keep the selected team available for another hire or training.
                if(hired&&!this.stick&&!this.keys.size)this.upgrades=new FarmUpgrades(station);
                this.saveChange();
            }else{
                this.play.cue?.('denied');
            }
        }
        if(this.fundingDirty&&!f.funding){
            this.fundingDirty=false;
            this.savedAt=f.visualClock;
            this.play.persist();
        }
        this.preloadFields();
        const landed=this.view.follow(f,dt,this.extraReady);
        if(landed)this.play.cue?.(landed==='mill'?'millFill':'dockDrop');
        if(f.visualClock-this.savedAt>=5){this.savedAt=f.visualClock;this.play.persist()}
    }

    private saveChange() {
        this.vibrate?.();
        this.savedAt=this.game.farm.visualClock;
        this.play.persist();
    }

    render(p:Drawing, shared:Paint=p) {
        const h=this.height, row=this.viewport.menuRow, bleed=row?.bleed||0;
        const state = this.state;
        const drawer=this.upgrades?.layout(this.game,this.drawerBottom);
        if(state==='ready') {
            this.view.draw(p,this.game,h,bleed,this.stick,row,this.extraReady,this.sceneReady,drawer);
        } else {
            p.box(0,-bleed,W,h+bleed,0,'#255b45');
            drawPageIcon(shared,'farm',W/2,h/2-180,175);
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
        if(drawer)this.upgrades?.render(p,this.game,drawer);
        drawTabs(shared,{page:'farm',extra:this.viewport.extra,row,hasFarm:true,buildReady:this.game.buildReady});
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
        if(this.upgrades && y<this.drawerBottom)return this.upgrades.down(x,y,this.drawerBottom,this.game);
        this.press=this.button(x,y);
        if(this.press==='board'||this.press==='factory')this.game.farm.interruptDwell();
        if(this.state!=='ready'||this.press!==undefined)return;
        this.stick={x,y,dx:0,dy:0};
    }
    move(x:number,v:number) {
        if(this.upgrades)return this.upgrades.move(x,v*this.height/H);
        const a=this.stick;if(!a)return;
        const dx=x-a.x,dy=v*this.height/H-a.y,d=Math.hypot(dx,dy);
        const k=d>8?clamp((d-8)/62,0,1)/d:0;
        a.dx=dx*k;a.dy=dy*k;
    }
    up(x:number,v:number) {
        if(this.upgrades&&this.press===undefined) {
            const action=this.upgrades.up(x,v*this.height/H,this.drawerBottom,this.game);
            if(action==='changed'||action==='gene'){
                this.play.cue?.(action==='gene'?'research':'enhance');
                this.saveChange();
            }else if(action)this.play.cue?.(action);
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
            this.play.selectPage(hit);
            return;
        }
        if(hit==='farm')return;
        if(hit==='retry'){
            this.play.cue?.('touch');
            if(this.base.state==='failed') {this.progress=undefined;void this.base.load()}
            else if(this.extra?.state==='failed')void this.extra.load();
            return;
        }
    }
    cancel(){this.keys.clear();this.press=undefined;this.stick=undefined;this.upgrades?.cancel();this.game.farm.stop()}
    hide(){this.cancel();this.upgrades=undefined;this.game.farm.interruptDwell()}
}

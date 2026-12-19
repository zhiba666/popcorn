import type { Play } from './Play';
import { clamp, jobCost } from './Farm';
import type { FarmStation, HarvestKind } from './Farm';
import { backButton, FarmView, teamTop } from './FarmView';
import type { Stick } from './FarmView';
import type { Drawing } from './Decor';
import { H, W } from './Viewport';
import type { Viewport } from './Viewport';

type State = 'idle' | 'loading' | 'failed' | 'ready';
type Button = 'exit' | 'retry' | 'dismiss' | number;

// A row can yield several pickups in one frame. Play one gesture at a time.
const soundInterval:Record<HarvestKind,number>={
    corn:.22, milk:.48, cane:.2, berry:.18, nut:.31, wheat:.27, cocoa:.34,
};

export interface FarmDevice {
    getSystemInfoSync(): { platform?: string };
    vibrateShort?(options: { fail: () => void }): void;
}

// A missing motor or a disabled host permission must never interrupt harvesting.
export function harvestVibration(device: FarmDevice) {
    if (!device.vibrateShort) return;
    try {
        const platform = device.getSystemInfoSync().platform ?? '';
        if (/^(devtools|windows|mac|macos|linux|pc)$/i.test(platform)) return;
    } catch { /* Some hosts only expose the vibration API. */ }
    let available = true;
    const fail = () => { available = false; };
    return () => {
        if (!available) return;
        try { device.vibrateShort?.({ fail }); }
        catch { fail(); }
    };
}

export class FarmDemo {
    private state: State = 'idle';
    private readonly view=new FarmView();
    private team=false;
    private stick?:Stick;
    private press?:Button;
    private savedAt=0;
    private lastPulse=-Infinity;
    private nextSound=0;
    active=false;
    constructor(private readonly viewport:Viewport, private readonly play:Play,
        private readonly prepare:()=>Promise<void>, private readonly vibrate?:()=>void) {}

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
        if(this.state==='ready'||this.state==='loading')return;
        this.state='loading';
        try {await this.prepare();this.state='ready'}
        catch(error){console.warn(error);this.state='failed'}
    }

    tick(dt:number) {
        if(!this.active)return;
        const g=this.game,f=g.farm;
        const visible=this.state==='ready'&&!this.team&&this.press===undefined;
        const input=visible?f.control(dt,this.stick?.dx,this.stick?.dy,this.checkStation):undefined;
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
        g.advance(dt,undefined,visible);
        if(input?.completed)this.complete(input.completed);
        this.view.follow(f,dt);
        if(f.clock-this.savedAt>=5){this.savedAt=f.clock;this.play.persist()}
    }

    private readonly checkStation=({area,action}:FarmStation)=>{
        const g=this.game,f=g.farm;
        if(action==='build')return g.construction(area).reason;
        if(typeof action==='number') {
            const missing=jobCost(f.fields[area],action)-f.coins;
            if(missing>0)return '还差 '+missing+' 农庄币';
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
        if((action==='build'&&!g.buildFarm(area)) || (typeof action==='number'&&!f.hire(area,action))) {
            f.say(this.checkStation(station));
            return;
        }
        this.savedAt=f.clock;
        this.play.persist();
    }
    render(p:Drawing) {
        const h=this.height, bleed=this.viewport.menuRow?.bleed||0;
        if(this.state==='ready') {
            this.view.draw(p,this.game,h,bleed,this.stick,this.team);
            return;
        }
        p.box(0,-bleed,W,h+bleed,0,'#255b45');
        backButton(p);
        p.text(this.state==='failed'?'农庄加载失败':'正在打开农庄…',375,h/2-50,34,'#fff6d7');
        if(this.state==='failed') {
            p.box(243,h/2+12,264,82,35,'#ffda72');
            p.text('重新加载',375,h/2+53,30,'#693c1a');
        }
    }

    private button(x:number,y:number):Button|undefined {
        const h=this.height, f=this.game.farm;
        if(this.team) {
            const dy=y-teamTop(h)-220, slot=Math.round(dy/126);
            if(x>=500&&x<=650&&Math.abs(dy-126*slot)<54&&f.fields[f.gate]?.workers[slot])return slot;
            return 'dismiss';
        }
        if(x<142&&y<92)return 'exit';
        if(this.state==='failed'&&Math.abs(x-375)<142&&Math.abs(y-h/2-53)<52)return 'retry';
    }
    down(x:number,v:number) {
        const y=v*this.height/H;
        this.press=this.button(x,y);
        if(this.press!==undefined)this.game.farm.interruptDwell();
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
        this.cancel();
        if(hit===undefined||hit!==this.button(x,v*this.height/H))return;
        const f=this.game.farm;
        if(hit==='exit'){this.active=false;this.play.persist();return}
        if(hit==='retry'){void this.enter();return}
        if(typeof hit==='number' && f.rest(f.gate,hit))this.play.persist();
        this.team=false;
    }
    cancel(){this.press=undefined;this.stick=undefined;this.game.farm.stop()}
    hide(){this.cancel();this.game.farm.interruptDwell();this.play.persist()}
}

import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { machineRoute } from '../cocos/assets/scripts/BoardSupply';
import { Game } from '../cocos/assets/scripts/Game';
import { Factory, maxSpeed } from '../cocos/assets/scripts/workshop/Factory';
import { controlsAt, expansionSeconds, FactoryCamera, ringBayReady, screen, stations, storePlacement } from '../cocos/assets/scripts/workshop/FactoryMap';
import { FactoryRoom } from '../cocos/assets/scripts/workshop/FactoryRoom';
import { PackingFeedback } from '../cocos/assets/scripts/workshop/PackingFeedback';
import { recorder } from './cocosDrawing';
import { benchKey, benchTurn, machineModel } from '../cocos/assets/scripts/workshop/WorkshopLayout';

test('panning separates the orchard from the factory while equipment, dials and gauges stay attached', () => {
    const g=Game.preset('complete'), room=new FactoryRoom(), r=recorder();
    for(let id=2;id<14;id++)ok(g.factory.fill(id,2));
    const draw=()=>{
        r.clear();
        room.draw(r.p,g,0,1211,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
        const at=(key:string)=>r.sprites.find(s=>s.sprite==='works/'+key)!;
        const pos=(key:string)=>r.images.indexOf('works/'+key);
        const front=benchKey(0,benchTurn(3,2));
        const housing=machineModel(2,g.factory.state.units[2].speed);
        ok(pos('track2')>=0 && pos('track2')<pos(front) && pos(front)<pos(housing));
        ok(pos('front3')>pos(housing) && r.masks>=3);
        const connectors=r.images.filter(k=>k==='works/undercarriage');
        equal(connectors.length,12);
        const state=r.sprites.filter(s=>s.sprite==='works/badgeCorn'||s.sprite==='works/badgeRice');
        ok(state.length>=12);
        const v=room.camera.view(1211,3);
        for(const st of stations(g.factory).filter(s=>s.id>=2 && s.id<14)){
            const a=controlsAt(v,st);
            ok(state.some(b=>Math.abs(b.x-a.panelX)<35 &&
              Math.abs(b.y-a.panelY-a.slope*(b.x-a.panelX))<.01));
            ok(r.sprites.some(b=>b.sprite==='works/settingsSmall' && b.x===a.gx && b.y===a.gy));
        }
        return ['horizon','meadow','ground3',front,housing].map(key=>at(key).x);
    };
    const before=draw();
    room.camera.pan(12,0,1211);
    const [far,near,roomX,benchX,motorX]=draw().map((x,i)=>x-before[i]);
    ok(0<far && far<near && near<roomX);
    for(const dx of [roomX,benchX,motorX])ok(Math.abs(dx-12)<.001);
});

test('inset controls keep separate finger targets and a clear boost area at every hall scale', () => {
    const f = new Factory(), camera = new FactoryCamera();
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        f.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!f.state.open[id]) ok(f.build(id));
        for (const factor of [.5, 1, 1.3, 2, 5]) {
            camera.enter();
            camera.view(1211, stage);
            camera.zoomAt(1211, factor, [375, 605]);
            const v = camera.view(1211, stage);
            const sites = stations(f);
            const gears = sites.filter(s => s.id < 18).map(s => controlsAt(v, s));
            for (const a of gears) {
                ok(a.touch >= 46 && a.touch > a.cog);
                for (const b of gears) {
                    ok(Math.abs(b.x - a.gx) > a.touch / 2 || Math.abs(b.y - a.gy) > a.touch / 2);
                    if (a === b) continue;
                    const gap = (a.touch + b.touch) / 2;
                    ok(Math.abs(b.gx - a.gx) >= gap || Math.abs(b.gy - a.gy) >= gap);
                }
            }
            for (const s of sites.filter(s => s.id >= 18)) {
                const [x, y] = screen(v, s.x, s.y);
                const { top, cy, height } = storePlacement(v, stage, s.id);
                ok(top < y && y < top + height);
                ok(top < cy && cy < top + height);
                for (const gear of gears) for (const targetY of [y,cy]) {
                    ok(Math.abs(gear.gx-x)>gear.touch/2 || Math.abs(gear.gy-targetY)>gear.touch/2,
                        'store and sign must remain tappable at station '+s.id);
                }
            }
        }
    }
});

test('the two central machines keep clear of neighbouring dials throughout the circular expansion', () => {
    const camera=new FactoryCamera(), factory=Game.preset('complete').factory;
    camera.expand(1211,2,3);
    for(let i=0;i<=60;i++){
        const view=camera.view(1211,3), e=view.expansion;
        const sites=stations(factory,undefined,e).filter(s=>s.id<16 &&
            (!e || e.progress>=ringBayReady || (s.id!==7 && s.id!==13)));
        for(const st of sites.filter(s=>s.id<2)){
            const a=controlsAt(view,st);
            for(const other of sites){
                if(st===other)continue;
                const b=controlsAt(view,other), gap=(a.touch+b.touch)/2;
                ok(Math.abs(a.gx-b.gx)>=gap || Math.abs(a.gy-b.gy)>=gap);
                ok(Math.abs(a.x-b.gx)>b.touch/2 || Math.abs(a.y-b.gy)>b.touch/2);
            }
        }
        camera.advance(expansionSeconds/60);
    }
});

test('overview mounts idle indicators on the machine, preserves alerts and restores detail on zoom', () => {
    const game = Game.preset('complete'), room = new FactoryRoom(), r = recorder();
    const draw = () => {
        r.clear();
        room.draw(r.p, game, 0, 1211, new PackingFeedback(), { hit() {}, construct() {}, feedback() {} });
    };
    draw();
    const icons = r.sprites.filter(s => s.sprite === 'works/badgeIdle');
    ok(icons.length > 0 && icons.every(s => s.width < 32));
    ok(!r.labels.has('待填料') && r.images.includes('works/hopper') && r.images.includes('works/idleParcel'));
    const view = room.camera.view(1211, 3);
    const site = stations(game.factory).find(s => s.id === 7)!;
    const { x, y } = controlsAt(view, site);
    ok(game.factory.fill(7, 4));
    draw();
    ok(r.sprites.some(s => s.sprite === 'works/badgeCorn' && s.y > y && Math.abs(x - s.x) < 30));
    ok(r.labels.has('4'));
    game.factory.state.units[7].job!.progress = 1;
    game.factory.state.supplies[8] = 0;
    draw();
    ok(r.labels.has('缺料') && r.labels.has('堵塞'));
    room.camera.focus(1211, 3, 8);
    draw();
    ok(r.labels.has('待填料'));
});

test('overview traces both shortages to the base machines and keeps the downstream icons clear of gears', () => {
    const game=Game.preset('complete'), room=new FactoryRoom(), r=recorder();
    const {units,supplies}=game.factory.state;
    for(const unit of units) {
        unit.job=undefined;
        unit.queued=0;
        unit.speed=maxSpeed;
    }
    supplies.fill(0);
    let warnings=0;
    const text=r.stage.text;
    r.stage.text=(...args)=>{
        if(args[0]==='缺料')warnings++;
        text(...args);
    };
    const draw=()=>{
        warnings=0;
        r.clear();
        room.draw(r.p,game,0,1211,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
        equal(r.images.filter(k=>k==='works/badgeMissing').length,warnings);
    };
    draw();
    equal(warnings,2);
    const view=room.camera.view(1211,3), sites=stations(game.factory);
    for(const key of ['works/plainPopcorn','works/plainRice'])
        equal(r.images.filter(k=>k===key).length,6);
    for(const st of sites.filter(s=>s.id<14)) {
        const {x,y,panelY,gx,gy,cog}=controlsAt(view,st);
        const key=st.id<2?'works/badgeMissing':st.id<8?'works/plainPopcorn':'works/plainRice';
        const onBench=[6,7,9,10,11,12,13].includes(st.id);
        const mark=r.sprites.find(s=>s.sprite===key && Math.abs(s.x-x)<35 &&
            (onBench ? Math.abs(s.y-panelY)<18 : s.y<y && s.y>y-75));
        ok(mark,'missing indicator for station '+st.id);
        ok(Math.hypot(mark.x-gx,mark.y-gy)>(mark.width+cog)/2);
    }
    for(const z of [.54,.56,.54,.62]) {
        room.camera.zoomAt(1211,z/room.camera.view(1211,3).scale,[375,605]);
        draw();
        if(z<.6)equal(warnings,2);
        else ok(warnings>2); // Only part of the ring is on screen after zooming.
    }
});

test('an isolated ingredient shortage stays labelled beside active and blocked machines', () => {
    const game=Game.preset('complete'), room=new FactoryRoom(), r=recorder();
    const f=game.factory;
    ok(f.fill(10,2) && f.fill(5,2));
    f.state.units[5].job!.progress=1;
    f.state.supplies[4]=0; // Only the strawberry popcorn machine needs more berries.
    room.draw(r.p,game,0,1211,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
    equal(r.images.filter(k=>k==='works/badgeMissing').length,1);
    ok(r.labels.has('缺料') && r.labels.has('堵塞') && r.images.includes('works/badgeBlocked'));
    ok(r.images.includes('works/badgeRice') && r.labels.has('2'));
});

test('a shared input keeps one visible label when its source is offscreen or starts running', () => {
    const game=Game.preset('complete'), room=new FactoryRoom(), r=recorder();
    const {supplies,units}=game.factory.state;
    supplies[0]=supplies[8]=0;
    units[0].job=undefined;
    const draw=()=>{
        r.clear();
        room.draw(r.p,game,0,1211,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
        return r.sprites.filter(s=>s.sprite==='works/badgeMissing');
    };
    const camera=room.camera;
    camera.zoomAt(1211,.54/camera.view(1211,3).scale,[375,605]);
    camera.pan(480,0,1211);
    const visible=draw();
    equal(visible.length,1);
    ok(visible[0].x+visible[0].width/2<=750);
    camera.enter();
    units[0].job={id:0,rank:1,progress:.25};
    equal(draw().length,1);
    supplies[8]=1;
    equal(draw().length,0);
    supplies[4]=0;
    equal(draw().length,1); // Two machines share the strawberry field.
});

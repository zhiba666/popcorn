import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { machineRoute } from '../cocos/assets/scripts/BoardSupply';
import { Game } from '../cocos/assets/scripts/Game';
import { maxSpeed } from '../cocos/assets/scripts/workshop/Factory';
import { controlsAt, expansionSeconds, screen, stations, storePlacement } from '../cocos/assets/scripts/workshop/FactoryMap';
import { FactoryRoom } from '../cocos/assets/scripts/workshop/FactoryRoom';
import { PackingFeedback } from '../cocos/assets/scripts/workshop/PackingFeedback';
import { WorkshopMotion } from '../cocos/assets/scripts/workshop/WorkshopMotion';
import { recorder } from './cocosDrawing';
import { halls } from '../cocos/assets/scripts/workshop/FactoryRenders';

test('panning keeps the ground, machines, controls and foreground rail on the same projection', () => {
    const g=Game.preset('complete'), room=new FactoryRoom(), r=recorder();
    for (let id=2;id<14;id++) ok(g.factory.fill(id,2));
    const draw=()=>{
        r.clear();
        room.draw(r.p,g,0,1211,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
        const pos=(key:string)=>r.images.indexOf('works/'+key);
        ok(pos('ground3')>=0 && pos('belt_3_16_0')>pos('ground3'));
        ok(pos('run2_0')>pos('belt_3_16_0') && pos('front3')>pos('run2_0'));
        equal(r.images.filter(k=>k.startsWith('works/chute_')).length,12);
        const badges=r.sprites.filter(s=>s.sprite==='works/badgeCorn'||s.sprite==='works/badgeRice');
        const v=room.camera.view(1211,3);
        for(const st of stations(g.factory).filter(s=>s.id>=2 && s.id<14)){
            const control=controlsAt(v,st);
            ok(badges.some(b=>Math.abs(b.x-control.panelX)<.01 && Math.abs(b.y-control.panelY)<.01));
        }
        return ['ground3','belt_3_16_0','run2_0','front3'].map(key=>r.sprites[pos(key)].x);
    };
    const before=draw();
    room.camera.pan(12,0,1211);
    for(const [i,x] of draw().entries()) ok(Math.abs(x-before[i]-12)<.001);
});

test('run cycles are frame-rate independent, freeze on a jam and reset on re-entry', () => {
    const f=Game.preset('complete').factory;
    const coarse=new WorkshopMotion(), fine=new WorkshopMotion();
    f.state.units[2].job={id:2,rank:1,progress:.2};
    coarse.advance(f,.8,1);
    for(let i=0;i<48;i++) fine.advance(f,1/60,1);
    const turn=coarse.turns[2];
    ok(turn>0 && Math.abs(turn-fine.turns[2])<1e-10);
    f.state.units[2].job!.progress=1;
    coarse.advance(f,1.4,16);
    equal(coarse.turns[2],turn);
    coarse.clear();
    equal(coarse.turns[2],0);
});

test('the clock tower is accessible at maximum zoom on both screen heights', () => {
    const game=Game.preset('complete'),room=new FactoryRoom(),r=recorder();
    for (const bottom of [1211,1677]) {
        const v=room.camera.view(bottom,3);
        room.camera.zoomAt(bottom,1.6/v.scale,screen(v,...halls[3].clock!),[375,560]);
        r.clear();
        room.draw(r.p,game,0,bottom,new PackingFeedback(),{hit(){},construct(){},feedback(){}});
        const hand=r.sprites.find(s=>s.sprite==='works/clock_0');
        ok(hand && hand.x>270 && hand.x<480 && hand.y>350 && hand.y<750);
    }
});

function machineTargets(game: Game, room: FactoryRoom) {
    const areas: { id: number; left: number; top: number; w: number; h: number }[] = [];
    room.draw(recorder().p, game, 0, 1211, new PackingFeedback(), {
        hit() {}, construct() {}, feedback() {},
        machine(id, left, top, w, h) {
            ok(left >= 0 && top >= 94 && left + w <= 750 && top + h <= 1211);
            areas.push({ id, left, top, w, h });
        },
    });
    // Check the full movement allowance around a touch before it becomes a pan.
    const margin = 10;
    return (x: number, y: number) => areas.filter(a =>
        x + margin >= a.left && x - margin <= a.left + a.w &&
        y + margin >= a.top && y - margin <= a.top + a.h).map(a => a.id);
}

test('machine centres, stores and their signs remain distinct finger targets at every hall scale', () => {
    const game = new Game(), room = new FactoryRoom(), f = game.factory, camera = room.camera;
    for (const [stage, count] of [3, 8, 12, 14].entries()) {
        f.expand(stage);
        for (const id of machineRoute.slice(0, count)) if (!f.state.open[id]) ok(f.build(id));
        for (const factor of [.5, 1, 1.3, 2, 5]) {
            camera.reset();
            camera.view(1211, stage);
            camera.zoomAt(1211, factor, [375, 605]);
            const v = camera.view(1211, stage);
            const sites = stations(f);
            const targets = machineTargets(game, room);
            for (const s of sites.filter(s => s.id < 18)) {
                const { x, y, w, bodyTop, bodyBottom } = controlsAt(v, s);
                ok(w >= 46 && bodyBottom - bodyTop >= 46);
                ok(bodyTop <= y - 10 && bodyBottom >= y + 10);
                if (x >= 0 && x <= 750 && y >= 94 && y <= 1211)
                    deepStrictEqual(targets(x, y), [s.id], 'machine ' + s.id + ' in hall ' + stage);
            }
            for (const s of sites.filter(s => s.id >= 18)) {
                const [x, y] = screen(v, s.x, s.y);
                const { top, cy, height } = storePlacement(v, stage, s.id);
                ok(top < y && y < top + height);
                ok(top < cy && cy < top + height);
                for (const targetY of [y,cy])
                    deepStrictEqual(targets(x, targetY), [], 'store and sign must remain tappable at station ' + s.id);
            }
        }
    }
});

test('the two central machines keep clear of neighbouring tap targets throughout the last expansion', () => {
    const game=Game.preset('complete'), room=new FactoryRoom(), camera=room.camera;
    camera.expand(1211,2,3);
    for(let i=0;i<=60;i++){
        const view=camera.view(1211,3), e=view.expansion;
        const targets=machineTargets(game,room);
        for(const st of stations(game.factory,undefined,e).filter(s=>s.id<2)){
            const {x,y}=controlsAt(view,st);
            deepStrictEqual(targets(x,y),[st.id], 'machine '+st.id+' at frame '+i);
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

test('overview traces both shortages to the base machines and keeps the downstream icons clear of machine centres', () => {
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
        const {x,y,panelY}=controlsAt(view,st);
        const key=st.id<2?'works/badgeMissing':st.id<8?'works/plainPopcorn':'works/plainRice';
        const onBench=[4,5,7,10,11,13].includes(st.id);
        const mark=r.sprites.find(s=>s.sprite===key && Math.abs(s.x-x)<35 &&
            (onBench ? Math.abs(s.y-panelY)<18 : s.y<y && s.y>y-75));
        ok(mark,'missing indicator for station '+st.id);
        ok(Math.hypot(mark.x-x,mark.y-y)>mark.width/2);
    }
    for(const z of [.54,.56,.54,.62]) {
        room.camera.zoomAt(1211,z/room.camera.view(1211,3).scale,[375,605]);
        draw();
        if(z<.6)equal(warnings,2);
        else ok(warnings>2); // Only part of the hall is on screen after zooming.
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
    camera.reset();
    units[0].job={id:0,rank:1,progress:.25};
    equal(draw().length,1);
    supplies[8]=1;
    equal(draw().length,0);
    supplies[4]=0;
    equal(draw().length,1); // Two machines share the strawberry field.
});

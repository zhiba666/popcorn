import { machineProducts } from '../../cocos/assets/scripts/Config';
import { Game } from '../../cocos/assets/scripts/Game';
import { controlsAt, expansionSeconds, screen, stations } from '../../cocos/assets/scripts/workshop/FactoryMap';
import { ringCenter } from '../../cocos/assets/scripts/workshop/WorkshopLayout';
import { maxSpeed } from '../../cocos/assets/scripts/workshop/Factory';
import { tabTop } from '../../cocos/assets/scripts/ui/Navigation';
import { hall } from './scenes';
import type { Sequences } from './motion';

export function factoryMotion({ play, paint, sequence, clear, tap, labels }: Sequences) {
    const bottom = tabTop(0);
    const visit = (game: Game) => {
        const p = play(game);
        p.selectPage('factory');
        clear();
        p.render(paint);
        return p;
    };
    {
        const p = visit(new Game()), camera = p.floor.camera;
        const origin = screen(camera.view(bottom, 0), 151, 410);
        camera.zoomAt(bottom, 3, origin, [375, 602]);
        let time = 0;
        const frames = sequence('mechanic', 5, 2, [153, 414, 420, 359], i => {
            const at = [.24, 1.07, 1.24, 1.415, 1.65, 2.41, 2.62, 3.34, 3.95, 4.5][i];
            p.tick(at - time);
            time = at;
            p.render(paint);
        });
        if (!frames.has('works/tech6') || !frames.has('uiDrop')) throw Error('Missing mechanic stroke');
    }
    {
        const g = new Game();
        g.farm.fields[0].open = true;
        const p = visit(g);
        tap(p, '免费建造');
        if (!p.game.factory.state.open[0] || p.floor.panel?.id !== 0) throw Error('Build event failed');
        sequence('installation', 4, 2, [39, 196, 688, 1014], i => {
            p.tick([.03, .16, .12, .14, .11, .065, .08, .22][i]);
            p.render(paint);
        });
    }
    {
        const p = visit(hall(30)), camera = p.floor.camera;
        const axle = screen(camera.view(bottom, 3), 0, ringCenter - 167);
        camera.zoomAt(bottom, 2.35, axle, [375, 595]);
        const frames = sequence('clockworks', 3, 2, [78, 208, 594, 747], i => {
            p.tick([.18, .42, 2.85, 7.3, 9.1, 15.14][i]);
            p.render(paint);
        });
        for (const id of ['powerTower', 'towerWheel', 'clockHand', 'puff']) {
            if (!frames.has('works/' + id)) throw Error('Missing clock tower part: ' + id);
        }
    }
    {
        const p = visit(hall(30)), camera = p.floor.camera, f = p.game.factory;
        const aim = (x: number) => {
            const view = camera.view(bottom, 3);
            camera.zoomAt(bottom, 1.48 / view.scale, screen(view, x, -245), [375, 560]);
        };
        aim(633);
        const boiler = sequence('pressure', 3, 2, [124, 223, 502, 557], i => {
            if (i === 1) {
                f.state.supplies.fill(2000);
                for (let id = 2; id < 14; ++id) f.fill(id, 9);
            }
            p.tick([.27, .09, .19, .25, .37, .45][i]);
            p.render(paint);
        });
        if (!boiler.has('works/pressureDial') || !boiler.has('works/pressureHand')) throw Error('Missing gauge');
        aim(-630);
        const flues = sequence('chimneys', 3, 2, [62, 123, 626, 624], i => {
            p.tick(i ? .157 : .1);
            p.render(paint);
        });
        if (!flues.has('works/flueLip') || !flues.has('works/puff')) throw Error('Missing exhaust');
        aim(0);
        const high = sequence('skylight', 3, 1, [68, 151, 614, 467], () => {
            p.tick(.23);
            p.render(paint);
        });
        if (!high.has('works/skyPop')) throw Error('Missing popcorn crest');
    }
    {
        const g = hall(26);
        for (const order of g.current()) {
            if (!g.prepareTicket(order) || !g.deliver(order)) throw Error('Missing order ' + order.id);
        }
        if (!g.confirmDay() || g.blueprint !== 7) throw Error('No circular extension');
        const p = visit(g);
        tap(p, '使用蓝图');
        if (p.game.factory.state.stage !== 3 || p.floor.panel?.id !== 7) throw Error('Missing machine 7');
        sequence('circular-build', 4, 2, [0, 119, 750, 1086], i => {
            p.tick([.02, .22, .19, .16, .22, .115, .075, .14][i]);
            p.render(paint);
        });
    }
    {
        const p = visit(hall(12)), f = p.game.factory;
        f.state.supplies.fill(250);
        if (!f.fill(2, 12)) throw Error('No ingredients');
        p.tick(.35);
        p.floor.focus(p.game, 2, bottom);
        sequence('load', 3, 2, [65, 347, 620, 426], i => {
            p.tick([.01, .095, .18, .09, .04, .08][i]);
            clear();
            p.render(paint);
            if (i >= 2) {
                const y = labels.get('uiGrip')![1];
                if (i === 2) p.down(375, y);
                const x = [375, 375, 516, 373, 242, 138][i];
                p.move(x, y);
                if (i === 5) p.up(x, y);
                clear();
                p.render(paint);
            }
        });
        p.tick(.38);
        clear();
        p.render(paint);
        tap(p, 'uiClose');
        p.tick(.32);
        clear();
        p.render(paint);
        const station = stations(f).find(s => s.id === 2)!;
        const {x, y} = controlsAt(p.floor.camera.view(bottom, f.state.stage), station);
        const coins = p.game.coins, start = f.state.units[2].job!.progress;
        sequence('tap-and-fill', 3, 2, [0, 180, 750, 880], i => {
            if (i === 0 || i === 2) p.down(x, y);
            if (i === 0 || i === 5) p.up(x, y);
            p.tick([.02, .25, .1, .133, .02, .28][i]);
            p.render(paint);
            if (i === 0 && f.state.units[2].job!.progress < start + .1) throw Error('No tap progress');
            if ((i >= 4) !== !!p.floor.panel || p.game.coins !== coins) throw Error('Fill gesture ' + i);
        });
        sequence('factory-consoles', 2, 2, [0, 118, 750, 1068], i => {
            p.floor.panel = { id: [18, 19, 14, 15][i] };
            p.tick(.5);
            p.render(paint);
        });
    }
    {
        const p = visit(Game.preset('complete')), f = p.game.factory;
        p.tick(.76);
        const before = f.totalStock;
        f.state.units[14].job = { id: 2, rank: 1, progress: .99 };
        const frames = sequence('shop-courier', 2, 4, [293, 1208, 396, 126], i => {
            p.tick([.06, .19, .12, .13, .14, .15, .28, .21][i]);
            p.render(paint);
        });
        if (!frames.has('shopCourier') || !frames.has('courierTire') || f.totalStock <= before)
            throw Error('Missing counter shipment');
    }
    {
        const p = visit(Game.preset('complete')), f = p.game.factory;
        p.floor.panel = { id: 18 };
        const before = f.state.supplies[4];
        const arrived = sequence('produce', 2, 3, [60, 595, 628, 340], i => {
            if (i === 2) f.deliverSupplies([0, 0, 0, 0, 5, 0, 0, 0]);
            p.tick([.13, .35, .035, .092, .11, .28][i]);
            p.render(paint);
        });
        for (const item of ['willow', 'grainBin', 'spark', 'plainRice', 'plainPopcorn'])
            if (!arrived.has('works/' + item)) throw Error('Missing inventory art ' + item);
        if (f.state.supplies[4] !== before + 5) throw Error('Missing fresh fruit');
    }
    {
        const p = visit(Game.preset('complete')), total = p.game.factory.totalStock;
        p.floor.panel = { id: 19 };
        p.tick(.52);
        clear();
        p.render(paint);
        const [x, y] = labels.get(machineProducts[13])!;
        const display = sequence('showcase', 2, 4, [61, 715, 628, 315], i => {
            if (i === 1) p.down(x, y);
            if (i === 2) p.up(x, y);
            p.tick([.01, .12, .016, .068, .062, .08, .076, .13][i]);
            p.render(paint);
        });
        for (const item of ['riceSaucer', 'cornSaucer', 'riceShelf', 'cornShelf'])
            if (!display.has('works/' + item)) throw Error('Missing product display ' + item);
        if (p.floor.panel?.product !== 13 || p.game.factory.totalStock !== total)
            throw Error('Incorrect display selection');
    }
    {
        const p = visit(Game.preset('complete')), f = p.game.factory;
        p.floor.focus(p.game, 8, bottom);
        p.tick(.52);
        clear();
        p.render(paint);
        const stock = f.state.supplies[2];
        tap(p, '填料');
        const flight = (name: string) => sequence(name, 2, 3, [55, 211, 437, 283], i => {
            p.tick([.042, .095, .098, .091, .085, .111][i]);
            p.render(paint);
        });
        flight('feed');
        p.tick(.18);
        clear();
        p.render(paint);
        const line = labels.get('uiGrip')![1];
        p.down(375, line);
        p.move(108, line);
        p.up(108, line);
        clear();
        p.render(paint);
        tap(p, '取料');
        flight('refund');
        if (f.state.supplies[2] >= stock || f.state.units[8].queued) throw Error('Incorrect material return');
    }
    for (const day of [2, 12, 24, 30]) {
        const p = visit(hall(day)), f = p.game.factory;
        f.state.supplies.fill(2000);
        for (let id = 2; id < 14; ++id) if (f.state.open[id]) f.fill(id, 5);
        p.tick(.32);
        // Pull back from the closer entry view to include both edge machines.
        p.floor.camera.zoomAt(bottom, .1, [375, 600]);
        // Sample each housing in its actual hall orientation. Hold a parcel on
        // the lip at each grade, including grades from older saves.
        sequence('motors-' + day, 2, 3, [0, 142, 750, 890], i => {
            for (const [id, unit] of f.state.units.entries()) {
                if (!f.state.open[id]) continue;
                unit.speed = Math.min(i * 2, maxSpeed);
                if (id >= 14 && id < 16) unit.job = { id: id === 14 ? 2 : 8, rank: 1, progress: .7 };
                if (unit.job && id >= 2 && id < 14) {
                    unit.job.progress = .985;
                    unit.job.rank = i + 1;
                }
            }
            p.render(paint);
        });
    }
    {
        const p = visit(hall(30)), f = p.game.factory;
        p.floor.camera.expand(bottom, 2, 3);
        sequence('rotunda', 3, 2, [0, 145, 750, 917], i => {
            p.tick(i ? expansionSeconds * .2 : .005);
            p.render(paint);
        });
        for (const id of [2, 7, 8, 13]) {
            const unit = f.state.units[id];
            unit.speed = 1;
            unit.job = { id, rank: 1, progress: .15 };
            p.floor.camera.focus(bottom, 3, id);
            p.floor.camera.zoomAt(bottom, 1.45, [375, 600]);
            sequence('motor-' + id, 4, 2, [175, 334, 400, 470], i => {
                if (i === 1) p.floor.motion.tap(id);
                if (i === 2) {
                    p.floor.motion.install(id, 'speed', unit.speed);
                    ++unit.speed;
                }
                p.tick([.26, .057, .068, .15, .14, .17, .14, .25][i]);
                p.render(paint);
            });
        }
        for (const id of [14, 15]) {
            const unit = f.state.units[id], series = id - 14, source = series ? 8 : 2;
            const before = f.totalStock;
            p.floor.camera.focus(bottom, 3, id);
            p.floor.camera.zoomAt(bottom, 1.37, [375, 600]);
            unit.job = { id: source, rank: 1, progress: .53 };
            sequence('sealer-' + id, 3, 2, [150, 345, 450, 438], i => {
                p.tick([.017, .33, .19, .11, .11, .16][i]);
                p.render(paint);
            });
            if (f.totalStock <= before) throw Error('Incomplete packer cycle ' + id);
        }
        for (let id = 2; id < 14; ++id) f.state.units[id].job = { id, rank: 1, progress: 1 };
        f.state.supplies.fill(0);
        p.floor.camera.reset();
        sequence('congestion', 2, 1, [0, 162, 750, 883], i => {
            if (i) p.tick(.21);
            p.render(paint);
        });
    }
}


import type { Paint } from '../Paint';
import { factoryGoodsArt, machineIcon } from '../Paint';
import { trays } from './FactoryCargo';
import { halls } from './FactoryRenders';
import { screen, type Scenery } from './FactoryMap';

// Minimal geometry for render hosts without the baked Cocos atlas.
export function basicFloor(p:Paint,scene:Scenery) {
    const {factory,view,stations}=scene;
    const {stage,open}=factory.state, hall=halls[stage];
    const z=view.scale;
    p.box(0,view.top,750,view.bottom-view.top,0,'#fff1c4');
    for (let s=0;s<hall.lines.length;s++) {
        if (!open[16+s]) continue;
        for (const id of Object.keys(hall.lines[s].paths)) if (open[+id])
            p.path?.(hall.lines[s].paths[+id].map(pt=>screen(view,...pt)),'#4d575a',54*z);
        for (const item of trays(scene,s))
            factoryGoodsArt(p,item.id,1,...screen(view,...item.at),50*z*item.scale);
    }
    for (const {id,x,y} of stations) machineIcon(p,id,...screen(view,x,y-84),154*z);
}

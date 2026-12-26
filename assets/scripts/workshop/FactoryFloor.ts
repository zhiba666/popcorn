import type { Paint } from '../Paint';
import { factoryGoodsArt, machineIcon } from '../Paint';
import { lineLayout, bounds } from './WorkshopLayout';
import { screen } from './FactoryMap';
import type { Scenery } from './FactoryMap';

// Minimal geometry for render hosts without the baked Cocos atlas.
export function basicFloor(p:Paint,scene:Scenery) {
    const {factory,view,stations}=scene;
    const {stage,open,lanes}=factory.state;
    const [l,t,r,b]=bounds[stage];
    const z=view.scale;
    p.box(0,94,750,view.bottom-94,0,'#8aca83');
    p.box(...screen(view,l,t),(r-l)*z,(b-t)*z,stage===3?620*z:16*z,'#fff1c4');
    for(let s=0;s<2;s++) {
        if(!open[16+s])continue;
        const line=lineLayout(stage,s);
        p.path?.(line.points.map(pt=>screen(view,pt.x,pt.y)),'#4d575a',54*z);
        for(const cargo of lanes[s])
            factoryGoodsArt(p,cargo.id,cargo.rank,...screen(view,...line.at(line.length-cargo.distance)),50*z);
    }
    for(const {id,x,y} of stations) machineIcon(p,id,...screen(view,x,y),140*z);
}

import type { Paint } from '../Paint';
import { factoryGoodsArt, machineIcon } from '../Paint';
import { cargoPath, bounds, floorOutline } from './WorkshopLayout';
import { screen } from './FactoryMap';
import type { Scenery } from './FactoryMap';

// Minimal geometry for render hosts without the baked Cocos atlas.
export function basicFloor(p:Paint,scene:Scenery) {
    const {factory,view,stations}=scene;
    const {stage,open,lanes,units}=factory.state;
    const [l,t,r,b]=bounds[stage];
    const z=view.scale;
    p.box(0,94,750,view.bottom-94,0,'#8aca83');
    if (p.path)
        p.path(floorOutline(stage).map(point=>screen(view,...point)),'#fff1c4',0);
    else p.box(...screen(view,l,t),(r-l)*z,(b-t)*z,stage===3?620*z:16*z,'#fff1c4');
    for(let s=0;s<2;s++) {
        if(!open[16+s])continue;
        const line=cargoPath(stage,s,scene.motion.slideTier(2,units[2].speed),scene.motion.slideTier(3,units[3].speed));
        p.path?.(line.points.map(pt=>screen(view,pt.x,pt.y)),'#4d575a',54*z);
        for(const cargo of lanes[s])
            factoryGoodsArt(p,cargo.id,cargo.rank,...screen(view,...line.at(line.length-cargo.distance)),50*z);
    }
    for(const {id,x,y} of stations) machineIcon(p,id,...screen(view,x,y),140*z);
}

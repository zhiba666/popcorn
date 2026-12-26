import type { SkinAtlas } from '../Decor';
import type { Brush } from './FarmSprites';

const page = 'upgrade-panel';
export const panelArt: SkinAtlas = {
    upgradePanel:    { page, rect: [4, 4, 412, 472] },
    upgradeTitle:    { page, rect: [426, 4, 464, 128] },
    upgradeDisabled: { page, rect: [426, 140, 280, 106] },
    upgradeComplete: { page, rect: [716, 140, 280, 106] },
    upgradeAction:   { page, rect: [426, 252, 280, 110] },
    upgradePressed:  { page, rect: [716, 252, 280, 110] },
    upgradeWallet:   { page, rect: [426, 370, 280, 88] },
    upgradeInset:    { page, rect: [716, 370, 280, 88] },
    skillSpeed:      { page, rect: [4, 486, 160, 160] },
    skillBag:        { page, rect: [174, 486, 160, 160] },
    skillSwing:      { page, rect: [344, 486, 160, 160] },
    skillReach:      { page, rect: [514, 486, 160, 160] },
    skillTimer:      { page, rect: [684, 486, 160, 160] },
    upgradeClose:    { page, rect: [854, 486, 160, 160] },
};

// Each tuple holds the two source insets and the displayed horizontal inset.
// Cocos uses that ratio for both axes, keeping studs round at all panel heights.
export const panelSlices: Record<string, [number, number, number]> = {
    upgradePanel: [58, 58, 39],
    upgradeTitle: [48, 48, 30],
    upgradeAction: [45, 49, 42],
    upgradePressed: [45, 49, 39],
    upgradeDisabled: [40, 40, 37],
    upgradeComplete: [40, 40, 37],
    upgradeWallet: [44, 40, 30],
    upgradeInset: [44, 40, 33],
};

export function plate(p: Brush, id: string, x: number, y: number, width: number, height: number) {
    p.image(id, x, y, width, height, 1, 0, false, panelSlices[id]);
}

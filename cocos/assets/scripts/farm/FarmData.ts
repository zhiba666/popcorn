import type { SkinAtlas } from '../Decor';
export const pageOffsets: Record<string, [string, number, number]> = {
    "farm-truck": ["farm-controls",0,900],
    "farm-hud": ["farm-controls",480,1194],
    "corn-stalks": ["upgrade-panel",1024,0],
    "grove-dairy": ["field-harvest",0,1224],
    "rice-stalks": ["rice-land",1280,0]
};
// Preview X and detail texture ratio.
export const sceneSlots: Record<string, [number, number]> = {"valley-edge":[0,1],"fallow":[260,1],"harvest-decor":[648,0.75],"harvest-plaza":[892,0.8392857142857143],"duck-pond":[1120,1]};
export const farmArt: SkinAtlas = {
    clerk0: { page: 'stead', rect: [862, 338, 118, 126] },
    clerk1: { page: 'stead', rect: [986, 338, 118, 126] },
    clerk2: { page: 'stead', rect: [1110, 338, 118, 126] },
    clerk3: { page: 'stead', rect: [862, 474, 118, 126] },
    clerk4: { page: 'stead', rect: [986, 474, 118, 126] },
    clerk5: { page: 'stead', rect: [1110, 474, 118, 126] },
    staffKiosk: { page: 'stead', rect: [4, 4, 400, 304] },
    produceStand: { page: 'stead', rect: [412, 4, 260, 142] },
    loadingDeck: { page: 'stead', rect: [4, 338, 850, 266] },
    cartWay: { page: 'stead', rect: [4, 612, 1224, 274] },
    millPond: { page: 'stead', rect: [780, 4, 448, 326] },
    swim0: { page: 'stead', rect: [412, 154, 84, 78] },
    swim1: { page: 'stead', rect: [503, 154, 84, 78] },
    swim2: { page: 'stead', rect: [594, 154, 84, 78] },
    swim3: { page: 'stead', rect: [685, 154, 84, 78] },
    flutter0: { page: 'stead', rect: [412, 240, 84, 70] },
    flutter1: { page: 'stead', rect: [503, 240, 84, 70] },
    flutter2: { page: 'stead', rect: [594, 240, 84, 70] },
    rgLand: {"page":"ring-land","rect":[0,0,530,530]},
    rgRail: {"page":"ring-garden","rect":[236,4,160,90]},
    rgWhiteRail: {"page":"ring-garden","rect":[404,138,160,90]},
    rgBush: {"page":"ring-garden","rect":[572,4,160,111]},
    rgStone: {"page":"ring-garden","rect":[236,102,160,93]},
    rgFlowers: {"page":"ring-garden","rect":[404,4,160,126]},
    rgApron: {page:'ring-ground',rect:[4,4,392,392]},
    rgTree: {"page":"ring-garden","rect":[4,4,224,220]},
    rgBrokenRail: { page:'ring-houses', rect:[4,4,308,96] },
    rgBrokenWhiteRail: { page:'ring-houses', rect:[4,108,308,96] },
    soilDust: {page: 'farm-controls', rect: [407, 209, 128, 93]},
    dewDrop: {page: 'farm-controls', rect: [541, 210, 52, 78]},
    pondSplash: {page: 'farm-controls', rect: [405, 311, 184, 82]},
    farm32: {"page":"farm-controls","rect":[220,220,160,160]},
    farm37: {"page":"farm-controls","rect":[3,1247,160,160]},
    farm44: {"page":"farm-controls","rect":[169,1247,140,140]},
    farm49: {"page":"farm-controls","rect":[315,1247,140,140]}
};
export const cropSizes: Record<string, [number, number]> = {
    rgCorn: [147,160],
    rgStubble: [160,104],
    rgCow: [160,123],
    rgCane: [157,160],
    rgBerry: [160,131],
    rgBerryBare: [160,137],
    rgHazel: [160,160],
    rgHazelBare: [158,160],
    rgWheat: [160,144],
    rgCocoa: [160,153],
    rgCocoaBare: [160,155],
    row0ripe: [221,77],
    row0cut: [182,21],
    row2ripe: [259,74],
    row2cut: [223,24],
    row3ripe: [287,70],
    row3cut: [279,67],
    row5ripe: [231,62],
    row5cut: [195,21]
};
export const pivots: Record<string, number[]> = {
    rgCorn: [0.5,0.993827],
    rgCow: [0.5,0.992188],
    rgCane: [0.5,0.99359],
    rgBerry: [0.5,0.992126],
    rgHazel: [0.5,0.993711],
    rgWheat: [0.5,0.993399],
    rgCocoa: [0.5,0.99375],
    rgHazelBare: [0.5,0.99375],
    rgStubble: [0.5,0.987097],
    rgCocoaBare: [0.5,0.993808],
    rgBerryBare: [0.5,0.992509],
    rgRail: [0.5,0.987805],
    rgWhiteRail: [0.5,0.987805],
    rgBush: [0.5,0.990826],
    rgTree: [0.5,0.993808],
    rgStone: [0.5,0.989529],
    rgFlowers: [0.5,0.992157]
};
export const terrain = {
    fields: [
        {
            name: "玉米田",
            plot: {"dx":50,"dy":43,"oddRowShiftX":11},
            crop: {"ripe":"rgCorn","cut":"rgStubble","width":71,"cutWidth":32,"cutOpacity":1}
        },
        {
            name: "奶牛牧场",
            plot: {"dx":154,"dy":75,"oddRowShiftX":33.88},
            crop: {"ripe":"rgCow","cut":"rgCow","width":111,"cutWidth":111,"cutOpacity":1}
        },
        {
            name: "甘蔗田",
            plot: {"dx":62,"dy":32,"oddRowShiftX":13.64},
            crop: {"ripe":"rgCane","cut":"rgStubble","width":73,"cutWidth":37,"cutOpacity":1}
        },
        {
            name: "草莓园",
            plot: {"dx":67,"dy":64,"oddRowShiftX":14.74},
            crop: {"ripe":"rgBerry","cut":"rgBerryBare","width":86,"cutWidth":78,"cutOpacity":1}
        },
        {
            name: "坚果林",
            plot: {"dx":151,"dy":98,"oddRowShiftX":33.22},
            crop: {"ripe":"rgHazel","cut":"rgHazelBare","width":137,"cutWidth":137,"cutOpacity":1}
        },
        {
            name: "小麦田",
            plot: {"dx":54,"dy":41,"oddRowShiftX":11.88},
            crop: {"ripe":"rgWheat","cut":"rgStubble","width":69,"cutWidth":33,"cutOpacity":1}
        },
        {
            name: "可可园",
            plot: {"dx":126,"dy":135,"oddRowShiftX":27.72},
            crop: {"ripe":"rgCocoa","cut":"rgCocoaBare","width":138,"cutWidth":138,"cutOpacity":1}
        }
    ]
};

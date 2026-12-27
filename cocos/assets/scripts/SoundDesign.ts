import type { MainPage } from './ui/Navigation';

export const themes: Record<MainPage, string> = {
    farm: 'meadow', board: 'counter', factory: 'assembly',
};

// A gesture takes one voice even when it contains several layers of foley.
// Repeated actions use different takes. Only the combo follows a pitch ladder.
const cue = (takes: string[], gain: number, gap: number, priority = 1, duck = 0) =>
    ({ takes, gain, gap, priority, duck });

export const cues = {
    touch:     cue(['key', 'bead'], .36, .09),
    select:    cue(['bead', 'key'], .42, .09),
    open:      cue(['unfold'], .54, .15),
    close:     cue(['fold'], .45, .15),
    travel:    cue(['turn'], .5, .24),
    denied:    cue(['knock'], .45, .44, 2),

    dispense:  cue(['puff', 'pip', 'pock'], .43, .068),
    place:     cue(['bead', 'key'], .32, .08),
    switch:    cue(['lever'], .48, .12),
    store:     cue(['pocket'], .55, .13),
    retrieve:  cue(['lift'], .52, .13),
    discard:   cue(['fold'], .51, .14),
    combine:   cue(['kernel1', 'kernel2', 'kernel3', 'kernel4', 'kernel5'], .64, .055, 2),
    seal:      cue(['crystal'], .64, .12, 2, .32),
    ready:     cue(['shine'], .5, .36, 2),
    sale:      cue(['reward'], .7, .23, 3, .76),
    complete:  cue(['finale'], .78, .65, 4, 1.55),
    morning:   cue(['morning'], .63, .6, 3, .8),

    reap:      cue(['stalk', 'leaf'], .56, .14),
    pluck:     cue(['fruit', 'stem'], .45, .13),
    drop:      cue(['milk', 'drip'], .48, .16),
    load:      cue(['basket'], .44, .55),
    millFill:   cue(['grain', 'pour'], .43, .22),
    dockDrop:  cue(['parcel', 'carton'], .47, .22),
    dispatch:  cue(['trade'], .41, 1.8, 0),

    feed:      cue(['hopper'], .61, .14),
    refund:    cue(['rewind'], .55, .14),
    boost:     cue(['ratchet', 'lever'], .49, .09),
    packed:    cue(['stamp'], .32, 1.2, 0),
    construct: cue(['build'], .7, .45, 3, .82),
    enhance:   cue(['upgrade'], .65, .3, 3, .67),
    research:  cue(['bloom'], .66, .45, 3, 1.12),
};
export type GameCue = keyof typeof cues;

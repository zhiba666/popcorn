import { cancelled, RetryWindow } from './engine/BundleQueue';
import { ingredients, launchDays, productRoute } from './Config';
import type { MainPage } from './ui/Navigation';
import type { SkinAtlas } from './Decor';
import { extraFarmPages } from './farm/FarmFieldArt';
import { sceneSlots } from './farm/FarmData';
import { farmArt } from './farm/FarmView';

// Regular grids are sliced by CocosStage. The other pages are addressed by atlas frame id.
export const grids = {
    resources: ['icons', 'navigation'],
    board: ['stockDigits', 'stockPlate', 'effects', 'warehouse', 'dispensers', 'shop',
        'menuPopcorn', 'menuRice', 'menuDispensers', 'menuChest', 'menuPlate', 'menuDigits'],
    'board-rice': ['riceCakes'],
    production: ['harvest'],
    collection: ['customers'],
    workshop: [],
    'workshop-extra': [],
    'farm-scene': [],
    farm: [],
    'farm-work': [],
    'farm-extra': [],
} as const;
export type ArtName = keyof typeof grids;

// Gameplay already needs the farm coordinates before any textures are available.
// Keep each frame in just one bundle, even when both are loading at the same time.
export const workFarmPages = new Set(['upgrade-panel', 'bear-crew']);
export const riceDay = launchDays[productRoute.indexOf(ingredients.length)];
const base: SkinAtlas = {}, work: SkinAtlas = {}, extra: SkinAtlas = {}, scene: SkinAtlas = {};
for (const [id, entry] of Object.entries(farmArt)) {
    const target = workFarmPages.has(entry.page) ? work : extraFarmPages.has(entry.page) ? extra :
        sceneSlots[entry.page] ? scene : base;
    target[id] = entry;
}
// Two new sets of reactions in the same row-major order as the 18 guests.
// Reuse the avatar anchor, including when a portrait ducks behind the receipt.
const expressions: SkinAtlas = {};
for (let i = 0; i < 36; i++) {
    expressions[(i<18?'blink':'cheer') + i%18] = {
        page: 'reactions', rect: [i%6*144, Math.floor(i/6)*144, 144, 144],
    };
}
export const inlineArt: Partial<Record<ArtName, SkinAtlas>> = {
    farm: base, 'farm-work': work, 'farm-scene': scene, 'farm-extra': extra,
    collection: expressions, 'board-rice': {},
};

// The page owns navigation. A completed download only installs assets and requests a redraw.
export class ArtTask {
    state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    private attempt?: Promise<void>;
    private dropOnLoad = false;
    private readonly retry = new RetryWindow();
    constructor(private readonly prepare: (background: boolean, wanted: () => boolean) => Promise<void>,
                private readonly changed?: () => void, private readonly release?: () => void) {}

    load(background = false) {
        this.keep();
        if (!this.attempt || this.state === 'idle' || this.state === 'failed') this.attempt = this.run(background);
        return this.attempt;
    }

    warm() {
        if ((this.state === 'idle' || this.state === 'failed') && this.retry.ready(Date.now()))
            return this.load(true);
    }

    // A trim can arrive during a download. Returning to the page cancels it.
    keep() { this.dropOnLoad = false; }

    drop() {
        if (this.state === 'loading') { this.dropOnLoad = true; return; }
        if (this.state === 'ready') this.release?.();
        this.attempt = undefined;
        this.state = 'idle';
        this.retry.reset();
    }

    private async run(background: boolean) {
        this.state = 'loading';
        try {
            await this.prepare(background, () => !this.dropOnLoad);
            this.state = 'ready';
            this.retry.reset();
        } catch (error) {
            // A missed preload should never open the retry screen. One real
            // visit can try immediately even during the speculative backoff.
            this.state = background || error === cancelled ? 'idle' : 'failed';
            if (error !== cancelled) {
                console.warn(error);
                this.retry.fail(Date.now());
            }
        }
        if (this.dropOnLoad) this.drop();
        this.changed?.();
    }
}

export function waitForArt(tasks: readonly ArtTask[]) {
    if (tasks.every(task => task.state === 'ready')) return;
    for (const task of tasks) if (task.state === 'idle') void task.load();
    return {
        failed: tasks.some(task => task.state === 'failed'),
        retry: () => {
            for (const task of tasks) if (task.state === 'failed') void task.load();
        },
    };
}

const grounds = ['ground0', 'ground1', 'ground2', 'ground3'] as const;
const separatePages = {
    ground0: 'workshop', ground1: 'workshop-extra', ground2: 'workshop-extra',
    ground3: 'workshop-extra', ring: 'workshop-extra',
} as const;
export type ArtGroup = ArtName | keyof typeof separatePages;
// Maximum RGBA allocation, including all enabled mip levels, rounded up to
// 0.1 MiB. The atlas test recomputes these from source dimensions and .meta.
export const decodeMiB: Record<ArtGroup, number> = {
    resources: 12, farm: 32.8, 'farm-work': 7.9, 'farm-scene': 16.7, 'farm-extra': 18,
    production: 9.4, board: 31.2, 'board-rice': 7.1, collection: 13.2,
    workshop: 31.8, 'workshop-extra': 14, ground0: 8, ground1: 5, ground2: 4.8, ground3: 5.6, ring: 7,
};
type PageGroup = Exclude<ArtGroup, 'farm' | 'farm-work' | 'farm-extra' | 'resources'>;
export type PrepareArt = (group: ArtGroup, background: boolean, wanted: () => boolean) => Promise<void>;

export function bundleOf(group: ArtGroup): ArtName {
    return group in separatePages ? separatePages[group as keyof typeof separatePages] : group as ArtName;
}

// Each texture and its frame names must belong to just one releasable group.
export function groupAtlas(group: ArtGroup, index: SkinAtlas): SkinAtlas {
    const bundle = bundleOf(group);
    if (bundle !== 'workshop' && bundle !== 'workshop-extra') return index;
    const selected: SkinAtlas = {};
    for (const [id, entry] of Object.entries(index)) {
        const owner = entry.page in separatePages ? entry.page : bundle;
        if (owner === group) selected[id] = entry;
    }
    if (!Object.keys(selected).length) throw Error('工厂图集缺少贴图组 ' + group);
    return selected;
}

export class PageArt {
    private readonly tasks: Record<PageGroup, ArtTask>;
    private readonly board: ArtTask[];
    private readonly withRice: ArtTask[];
    private factory: ArtTask[] = [];
    private stage = -1;
    private from?: number;
    constructor(load: PrepareArt, changed: () => void,
                release: (group: ArtGroup) => void) {
        const task = (name: PageGroup) => new ArtTask((bg, wanted) => load(name, bg, wanted),
            changed, () => release(name));
        const t = this.tasks = {
            production: task('production'), board: task('board'), collection: task('collection'),
            'board-rice': task('board-rice'),
            workshop: task('workshop'), 'workshop-extra': task('workshop-extra'),
            ground0: task('ground0'), ground1: task('ground1'), ground2: task('ground2'),
            ground3: task('ground3'), ring: task('ring'), 'farm-scene': task('farm-scene'),
        };
        this.board = [t.production, t.board, t.collection];
        this.withRice = [...this.board, t['board-rice']];
    }

    waitFor(factory: boolean, stage: number, from?: number, rice = false) {
        if (!factory) {
            const tasks = rice ? this.withRice : this.board;
            for (const task of tasks) task.keep();
            return waitForArt(tasks);
        }
        if (stage !== this.stage || from !== this.from) {
            this.stage = stage;
            this.from = from;
            const groups: PageGroup[] = ['production', 'workshop', grounds[stage]];
            if (stage > 0) groups.push('workshop-extra');
            if (stage === 3) groups.push('ring');
            if (from !== undefined && from !== stage) groups.push(grounds[from]);
            for (const ground of grounds) if (!groups.includes(ground)) this.tasks[ground].drop();
            if (stage !== 3) this.tasks.ring.drop();
            if (!stage) this.tasks['workshop-extra'].drop();
            this.factory = groups.map(name => this.tasks[name]);
        }
        for (const task of this.factory) task.keep();
        return waitForArt(this.factory);
    }

    get sceneReady() { return this.tasks['farm-scene'].state === 'ready'; }

    preload(name: PageGroup) {
        return this.tasks[name].warm();
    }

    releasePage(page: MainPage) {
        const t = this.tasks;
        if (page === 'factory') {
            this.stage = -1;
            for (const ground of grounds) t[ground].drop();
            t.ring.drop();
            t['workshop-extra'].drop();
            t.workshop.drop();
        } else if (page === 'board') {
            t.collection.drop();
            t.board.drop();
            t['board-rice'].drop();
        } else t['farm-scene'].drop();
    }

    releaseProduction() { this.tasks.production.drop(); }

    releaseInactive(page: MainPage, rice = true) {
        if (page !== 'factory') this.releasePage('factory');
        else {
            // Keep both floors for the full expansion animation.
            for (const group of [...grounds, 'ring'] as const)
                if (!this.factory.includes(this.tasks[group])) this.tasks[group].drop();
        }
        if (page !== 'board') this.releasePage('board');
        else if (!rice) this.tasks['board-rice'].drop();
        if (page !== 'farm') this.releasePage('farm');
    }
}

import { cancelled, RetryWindow } from './engine/BundleQueue';
import { currentCalendar } from './Config';
import type { MainPage } from './ui/Navigation';
import type { SkinAtlas } from './Decor';
import { extraFarmPages } from './farm/FarmFieldArt';
import { sceneFarmPages } from './farm/FarmData';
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
    'workshop-late': [],
    'workshop-0': [],
    'workshop-1': [],
    'workshop-2': [],
    'workshop-3': [],
    'farm-scene': [],
    farm: [],
    'farm-work': [],
    'farm-extra': [],
} as const;
export type ArtName = keyof typeof grids;

// Gameplay already needs the farm coordinates before any textures are available.
// Keep each frame in just one bundle, even when both are loading at the same time.
export const workFarmPages = new Set(['upgrade-panel', 'bear-crew', 'corn-stalks', 'mill-preview']);
export const riceDay = currentCalendar.riceDay;
const base: SkinAtlas = {}, work: SkinAtlas = {}, extra: SkinAtlas = {}, scene: SkinAtlas = {};
for (const [id, entry] of Object.entries(farmArt)) {
    const target = workFarmPages.has(entry.page) ? work : extraFarmPages.has(entry.page) ? extra :
        sceneFarmPages.has(entry.page) ? scene : base;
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

export const hallBundles = ['workshop-0', 'workshop-1', 'workshop-2', 'workshop-3'] as const;
const equipment = ['workshop-extra', 'workshop-late'] as const;
const expansionGroups = [...hallBundles, ...equipment] as const;
// Cold loads and background requests share the same list. Each extension
// keeps its equipment and replaces its hall, including the conveyor rails.
export const factoryBundles = hallBundles.map((hall, stage) =>
    ['workshop', hall, ...equipment.slice(0, stage)] as const);

// Maximum RGBA allocation, including all enabled mip levels, rounded up to
// 0.1 MiB. The atlas test recomputes these from source dimensions and .meta.
export const decodeMiB: Record<ArtName, number> = {
    resources: 12, farm: 20.2, 'farm-work': 9.2, 'farm-scene': 27.6, 'farm-extra': 24.8,
    production: 9, board: 31.2, 'board-rice': 7.1, collection: 13.2,
    workshop: 14.9, 'workshop-extra': 15.6, 'workshop-late': 9.5,
    'workshop-0': 16.7, 'workshop-1': 11.7, 'workshop-2': 12.8, 'workshop-3': 14.3,
};
type PageGroup = Exclude<ArtName, 'farm' | 'farm-work' | 'farm-extra' | 'resources'>;
export type PrepareArt = (group: ArtName, background: boolean, wanted: () => boolean) => Promise<void>;

export class PageArt {
    private readonly tasks: Record<PageGroup, ArtTask>;
    private readonly board: ArtTask[];
    private readonly withRice: ArtTask[];
    private factory: ArtTask[] = [];
    private boardRice = false;
    private factoryRice = false;
    private stage = -1;
    private from?: number;
    constructor(load: PrepareArt, changed: () => void,
                release: (group: ArtName) => void) {
        const task = (name: PageGroup) => new ArtTask((bg, wanted) => load(name, bg, wanted),
            changed, () => release(name));
        const t = this.tasks = {
            production: task('production'), board: task('board'), collection: task('collection'),
            'board-rice': task('board-rice'),
            workshop: task('workshop'), 'workshop-extra': task('workshop-extra'),
            'workshop-0': task('workshop-0'), 'workshop-1': task('workshop-1'),
            'workshop-2': task('workshop-2'), 'workshop-3': task('workshop-3'),
            'workshop-late': task('workshop-late'), 'farm-scene': task('farm-scene'),
        };
        this.board = [t.production, t.board, t.collection];
        this.withRice = [...this.board, t['board-rice']];
    }

    waitFor(factory: boolean, stage: number, from?: number, rice = false) {
        if (!factory) {
            this.boardRice = rice;
            const tasks = rice ? this.withRice : this.board;
            for (const task of tasks) task.keep();
            return waitForArt(tasks);
        }
        if (stage !== this.stage || from !== this.from || rice !== this.factoryRice) {
            this.stage = stage;
            this.from = from;
            this.factoryRice = rice;
            const groups: PageGroup[] = ['production', ...factoryBundles[stage]];
            if (from !== undefined && from !== stage) groups.push(hallBundles[from]);
            if (rice) groups.push('board-rice');
            for (const group of expansionGroups) if (!groups.includes(group)) this.tasks[group].drop();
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
            this.factoryRice = false;
            for (const group of expansionGroups) t[group].drop();
            t.workshop.drop();
        } else if (page === 'board') {
            this.boardRice = false;
            t.collection.drop();
            t.board.drop();
        } else t['farm-scene'].drop();
        if (page !== 'farm' && !this.boardRice && !this.factoryRice) t['board-rice'].drop();
    }

    releaseProduction() { this.tasks.production.drop(); }

    releaseInactive(page: MainPage, rice = true) {
        if (page !== 'factory') this.releasePage('factory');
        else {
            // Keep both floors for the full expansion animation.
            for (const group of expansionGroups)
                if (!this.factory.includes(this.tasks[group])) this.tasks[group].drop();
        }
        if (page !== 'board') this.releasePage('board');
        else if (!rice) this.tasks['board-rice'].drop();
        if (page !== 'farm') this.releasePage('farm');
    }
}

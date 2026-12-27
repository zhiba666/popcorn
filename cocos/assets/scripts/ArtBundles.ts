import type { MainPage } from './ui/Navigation';
import type { SkinAtlas } from './Decor';
import { extraFarmPages } from './farm/FarmFieldArt';
import { sceneSlots } from './farm/FarmData';
import { farmArt } from './farm/FarmView';

// Regular grids are sliced by CocosStage. The other pages are addressed by atlas frame id.
export const grids = {
    resources: ['icons', 'navigation'],
    board: ['stockDigits', 'stockPlate', 'effects', 'warehouse', 'dispensers', 'riceCakes', 'shop'],
    production: ['harvest'],
    collection: ['customers'],
    workshop: [],
    'workshop-extra': [],
    'farm-scene': [],
    farm: [],
    'farm-extra': [],
} as const;
export type ArtName = keyof typeof grids;

// Gameplay already needs the farm coordinates before any textures are available.
// Keep each frame in just one bundle, even when both are loading at the same time.
const base: SkinAtlas = {}, extra: SkinAtlas = {}, scene: SkinAtlas = {};
for (const [id, entry] of Object.entries(farmArt)) {
    (extraFarmPages.has(entry.page) ? extra : sceneSlots[entry.page] ? scene : base)[id] = entry;
}
export const inlineArt: Partial<Record<ArtName, SkinAtlas>> = {
    farm: base, 'farm-scene': scene, 'farm-extra': extra, collection: {},
};

// The page owns navigation. A completed download only installs assets and requests a redraw.
export class ArtTask {
    state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    private attempt?: Promise<void>;
    private dropOnLoad = false;
    constructor(private readonly prepare: () => Promise<void>, private readonly changed?: () => void,
                private readonly release?: () => void) {}

    load() {
        if (!this.attempt || this.state === 'failed') this.attempt = this.run();
        return this.attempt;
    }

    // A trim can arrive during a download. Returning to the page cancels it.
    keep() { this.dropOnLoad = false; }

    drop() {
        this.dropOnLoad = this.state === 'loading';
        if (this.state !== 'ready') return;
        this.attempt = undefined;
        this.state = 'idle';
        this.release?.();
    }

    private async run() {
        this.state = 'loading';
        try {
            await this.prepare();
            this.state = 'ready';
        } catch (error) {
            console.warn(error);
            this.state = 'failed';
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
    ground3: 'workshop-extra', ring: 'workshop',
} as const;
export type ArtGroup = ArtName | keyof typeof separatePages;
type PageGroup = Exclude<ArtGroup, 'farm' | 'farm-extra' | 'resources'>;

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
    private factory: ArtTask[] = [];
    private stage = -1;
    private from?: number;
    constructor(load: (group: ArtGroup) => Promise<void>, changed: () => void,
                release: (group: ArtGroup) => void) {
        const task = (name: PageGroup) => new ArtTask(() => load(name), changed, () => release(name));
        const t = this.tasks = {
            production: task('production'), board: task('board'), collection: task('collection'),
            workshop: task('workshop'), 'workshop-extra': task('workshop-extra'),
            ground0: task('ground0'), ground1: task('ground1'), ground2: task('ground2'),
            ground3: task('ground3'), ring: task('ring'), 'farm-scene': task('farm-scene'),
        };
        this.board = [t.production, t.board, t.collection];
    }

    waitFor(factory: boolean, stage: number, from?: number) {
        if (!factory) {
            this.tasks.collection.keep();
            this.tasks.board.keep();
            return waitForArt(this.board);
        }
        if (stage !== this.stage || from !== this.from) {
            this.stage = stage;
            this.from = from;
            const groups: PageGroup[] = ['production', 'workshop', grounds[stage]];
            if (stage > 0) groups.push('workshop-extra');
            if (stage === 3) groups.push('ring');
            if (from !== undefined && from !== stage) groups.push(grounds[from]);
            for (const group of groups) this.tasks[group].keep();
            for (const ground of grounds) if (!groups.includes(ground)) this.tasks[ground].drop();
            if (stage !== 3) this.tasks.ring.drop();
            if (!stage) this.tasks['workshop-extra'].drop();
            this.factory = groups.map(name => this.tasks[name]);
        }
        return waitForArt(this.factory);
    }

    get sceneReady() { return this.tasks['farm-scene'].state === 'ready'; }

    preload(name: PageGroup, retry = false) {
        const task = this.tasks[name];
        task.keep();
        if (task.state === 'idle' || (retry && task.state === 'failed')) return task.load();
    }

    releaseInactive(page: MainPage) {
        if (page !== 'factory') {
            this.stage = -1;
            for (const ground of grounds) this.tasks[ground].drop();
            this.tasks.ring.drop();
            this.tasks['workshop-extra'].drop();
            this.tasks.workshop.drop();
        }
        if (page !== 'board') { this.tasks.collection.drop(); this.tasks.board.drop(); }
        if (page !== 'farm') this.tasks['farm-scene'].drop();
    }
}

import type { SkinAtlas } from './Decor';
import { extraFarmPages } from './farm/FarmFieldArt';
import { farmArt } from './farm/FarmView';

// Regular grids are sliced by CocosStage. The other pages are addressed by atlas frame id.
export const grids = {
    resources: ['icons', 'navigation'],
    board: ['stockDigits', 'stockPlate', 'effects', 'warehouse', 'dispensers', 'riceCakes', 'shop'],
    production: ['harvest'],
    collection: ['customers'],
    workshop: [],
    farm: [],
    'farm-extra': [],
} as const;
export type ArtName = keyof typeof grids;

// Gameplay already needs the farm coordinates before any textures are available.
// Keep each frame in just one bundle, even when both are loading at the same time.
const base: SkinAtlas = {}, extra: SkinAtlas = {};
for (const [id, entry] of Object.entries(farmArt)) {
    (extraFarmPages.has(entry.page) ? extra : base)[id] = entry;
}
export const inlineArt: Partial<Record<ArtName, SkinAtlas>> = {
    farm: base, 'farm-extra': extra, collection: {},
};

// The page owns navigation. A completed download only installs assets and requests a redraw.
export class ArtTask {
    state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    private attempt?: Promise<void>;
    constructor(private readonly prepare: () => Promise<void>, private readonly changed?: () => void) {}

    load() {
        if (!this.attempt || this.state === 'failed') this.attempt = this.run();
        return this.attempt;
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

export class PageArt {
    private readonly board: ArtTask[];
    private readonly factory: ArtTask[];

    constructor(load: (name: ArtName) => Promise<void>, changed: () => void) {
        const task = (name: ArtName) => new ArtTask(() => load(name), changed);
        const production = task('production'), collection = task('collection');
        this.board = [production, task('board'), collection];
        this.factory = [production, task('workshop')];
    }

    waitFor(page: { workshopVisible: boolean }) {
        return waitForArt(page.workshopVisible ? this.factory : this.board);
    }
}

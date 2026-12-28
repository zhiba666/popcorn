import type { SkinAtlas } from '../Decor';
import { flightSeconds, harvestKinds, type Farm, type Reward, type Spot } from './Farm';
import { harvest, playerValues } from './FarmGrowth';

const page = 'raccoon';
export const raccoonArt: SkinAtlas = {};

// Front, right, back, front-right, back-right. All directions share the same
// 192px cell and boot baseline at y=184. Left-facing views mirror these frames.
[16, 20, 24, 58, 62].forEach((first, row) => {
    for (let step = 0; step < 4; step++) {
        raccoonArt['farm' + (first + step)] = {
            page, rect: [4 + step * 200, 4 + row * 200, 192, 192],
        };
    }
});

for (let i = 0; i < 4; i++) {
    raccoonArt['greet' + i] = { page, rect: [4 + i * 200, 1004, 192, 192] };
}

// In the wider poses the boot anchor is (88, 146), still 38.5 world
// units below the centre. The extra width accommodates the pail and paws.
for (const [row, set] of ['pail', 'berryPick', 'reach'].entries()) {
    for (let i = 0; i < 4; i++) {
        raccoonArt[set + i] = { page: 'picking', rect: [4 + i * 184, 4 + row * 168, 176, 160] };
    }
}

const releaseAt = .37, landingAt = .228;
export type Handful = Spot & { crop: Reward; side: number; release: number };

// One fruit can be in the paws. Leave the others on their own trajectories.
// The launch point stays in world space if the player starts walking mid-throw.
export function updateHandful(farm: Farm, held?: Handful): Handful | undefined {
    if (held && farm.rewards.includes(held.crop) && held.crop.age < flightSeconds) {
        if (farm.moving) held.release = Math.min(held.release, held.crop.age);
        return held;
    }
    const kind = farm.toolKind;
    if (farm.moving || (kind !== 'berry' && kind !== 'nut' && kind !== 'cocoa')) return;
    const crop = farm.rewards.find(r => !r.pickupOnly && r.age === 0 && harvestKinds[r.area] === kind);
    if (crop) {
        const left = Math.cos(farm.heading) < -.38 || farm.facing === 'left';
        return { x: farm.player.x, y: farm.player.y, crop, side: left ? -1 : 1, release: releaseAt };
    }
}

export function reachHeight(age: number) {
    const u = Math.min(1, age / landingAt);
    return 80 * u * (1 - u);
}

export function pickingPose(farm: Farm, held?: Handful) {
    if (farm.moving) return;
    const kind = farm.toolKind;
    const tree = kind === 'nut' || kind === 'cocoa';
    const set = tree ? 'reach' : kind === 'berry' ? 'berryPick' : kind === 'milk' ? 'pail' : undefined;
    if (!set) return;
    // A strike with a full basket only knocks the crop to the ground.
    // Match the successful lift to the same flight that fills the basket.
    let age = held && held.release === releaseAt ? held.crop.age : Infinity;
    if (kind === 'milk') for (const reward of farm.rewards) {
        if (!reward.pickupOnly && harvestKinds[reward.area] === kind) age = Math.min(age, reward.age);
    }
    if (age < .43) {
        const landing = tree ? landingAt : .168;
        const u = Math.min(1, age / landing);
        const lift = tree ? reachHeight(age) : 0;
        const phase = age < landing ? 2 : age < releaseAt ? 3 : 0;
        return { id: set + phase, lift, tilt: (tree ? -.075 : .048) * Math.sin(u * Math.PI) };
    }
    if (!farm.toolTime) return;
    const progress = 1 - farm.toolTime * playerValues.swing[farm.skills.swing] / (100 * harvest.playerBeat);
    const bend = Math.sin(Math.PI * progress);
    return { id: set + (bend > .47 ? 1 : 0), lift: 0, tilt: (tree ? -.096 : .115) * bend };
}

// Keep the eyes closed for two or three rendered frames on a slow phone.
// A short anticipation pose at either end keeps the raised glove readable.
export function greeting(idle: number) {
    const t = idle % 10;
    if (t >= 2.7 && t < 2.84 || t >= 8.24 && t < 8.38) return 1;
    if (t < 4.7 || t >= 6.12) return undefined;
    if (t < 4.85 || t >= 5.97) return 0;
    if (t < 4.97) return 1;
    if (t < 5.10 || t >= 5.83) return 2;
    return t < 5.38 || t > 5.51 ? 3 : 2;
}

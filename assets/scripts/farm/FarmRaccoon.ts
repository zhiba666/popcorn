import type { SkinAtlas } from '../Decor';

const page = 'raccoon';
export const raccoonArt: SkinAtlas = {
    raccoonPortrait: { page, rect: [4, 1004, 192, 156] },
};

// Front, right, back, front-right, back-right. All directions share the same
// 192px cell and boot baseline at y=184. Left-facing views mirror these frames.
[16, 20, 24, 58, 62].forEach((first, row) => {
    for (let step = 0; step < 4; step++) {
        raccoonArt['farm' + (first + step)] = {
            page, rect: [4 + step * 200, 4 + row * 200, 192, 192],
        };
    }
});

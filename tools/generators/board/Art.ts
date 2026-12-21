// Frame names stay stable when a neighbour is removed from the atlas.
type Frame = [number, number, number, number];
export const frames: Record<string, Record<string, Frame>> = {
    'market-joinery': {
        wood0: [7, 25, 430, 121],
        wood1: [450, 25, 430, 121],
        wood2: [7, 168, 430, 121],
        wood3: [451, 169, 429, 120],
        wood4: [6, 315, 430, 109],
        wood5: [450, 315, 430, 109],
    },
    'market-album': {
        book0: [4, 18, 600, 562],
        book2: [32, 598, 550, 642],
        book3: [618, 818, 636, 181],
    },
    'market-kit': {
        shop6: [6, 473, 207, 95],
        shop7: [220, 425, 186, 188],
        shop8: [415, 450, 204, 118],
    },
    'fittings': {
        fit0: [29, 95, 382, 376],
        fit1: [435, 93, 384, 379],
        fit2: [838, 96, 391, 375],
        fit3: [15, 567, 402, 194],
        fit4: [425, 567, 401, 194],
        fit5: [833, 567, 403, 194],
        fit7: [429, 906, 396, 205],
        fit8: [837, 905, 399, 206],
    },
};

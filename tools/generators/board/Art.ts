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
        book3: [618, 818, 636, 181],
    },
    'market-kit': {
        shop6: [6, 473, 207, 95],
        shop7: [220, 425, 186, 188],
        shop8: [415, 450, 204, 118],
    },
};

// Cropping data for the offline Cocos texture generator.
export const sourceSheets = { fittings: [3, 3],
    tray: [1, 1], market: [3, 3], joinery: [2, 3], album: [2, 2] };
type SourceSheet = keyof typeof sourceSheets;
type Frame = [number, number, number, number];
export const frames: Partial<Record<SourceSheet, Frame[]>> = {
    market: [
        [15, 15, 190, 192], [218, 15, 190, 192], [422, 15, 191, 192],
        [13, 221, 191, 190], [221, 210, 182, 205], [417, 235, 201, 165],
        [6, 473, 207, 95], [220, 425, 186, 188], [415, 450, 204, 118],
    ],
    joinery: [
        [7, 25, 430, 121], [450, 25, 430, 121],
        [7, 168, 430, 121], [451, 169, 429, 120],
        [6, 315, 430, 109], [450, 315, 430, 109],
    ],
    album: [
        [4, 18, 600, 562], [628, 130, 621, 328],
        [32, 598, 550, 642], [618, 818, 636, 181],
    ],
    fittings: [
        [29, 95, 382, 376], [435, 93, 384, 379], [838, 96, 391, 375],
        [15, 567, 402, 194], [425, 567, 401, 194], [833, 567, 403, 194],
        [16, 905, 402, 206], [429, 906, 396, 205], [837, 905, 399, 206],
    ],
};
export type SourceArt = Record<SourceSheet, ImageBitmap[]>;

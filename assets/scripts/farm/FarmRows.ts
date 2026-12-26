import type { SkinAtlas } from '../Decor';

const page = 'field-harvest';

// Coordinates stay in the original seven-plot order. Each row has four root-centred cells.
const crops = [
  { row: 'row2', kind: 'cane', x: 6, cell: 124, ripe: 6, height: 148, cut: 456, stubble: 48,
    seedX: 6, seedY: 606, seedW: 100, seedH: 100, mapX: 514, mapCell: 12, mapH: 15, mapCut: 5 },
  { row: 'row3', kind: 'berry', x: 514, cell: 134, ripe: 6, height: 140, cut: 432, stubble: 134,
    seedX: 514, seedY: 840, seedW: 134, seedH: 108, mapX: 614, mapCell: 13, mapH: 14, mapCut: 13 },
  { row: 'row5', kind: 'wheat', x: 6, cell: 108, ripe: 712, height: 124, cut: 1090, stubble: 42,
    seedX: 514, seedY: 954, seedW: 100, seedH: 90, mapX: 714, mapCell: 11, mapH: 12, mapCut: 4 },
];

type RegisterStrip = (id: string, page: string, x: number, y: number, cell: number, h: number, small?: boolean) => void;

export function registerRows(registerStrip: RegisterStrip, fieldArt: SkinAtlas) {
  for (const c of crops) {
    for (let v = 0; v < 3; v++) {
      const ripe = c.row + 'ripe' + v, cut = c.row + 'cut' + v;
      registerStrip(ripe, page, c.x, c.ripe + v * c.height, c.cell, c.height);
      registerStrip(cut, page, c.x, c.cut + v * c.stubble, c.cell, c.stubble);
      registerStrip(ripe, page, c.mapX, 1054 + v * 18, c.mapCell, c.mapH, true);
      registerStrip(cut, page, c.mapX, 1110 + v * 18, c.mapCell, c.mapCut, true);
      fieldArt[c.kind + 'Sprout' + v] = {
        page, rect: [c.seedX + v * c.seedW, c.seedY, c.seedW, c.seedH],
      };
    }
  }
}

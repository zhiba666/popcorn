'use strict';

// Static landscape is baked at two resolutions. The smaller, independent
// buildings can appear as the player builds, without replacing the whole map.
module.exports = function createPark({ patterns, place, project, onFloor, round, spot }) {
  function road(c, width, surface, trace) {
    c.beginPath(); trace(); c.lineJoin = 'round'; c.lineCap = 'round';
    for (const [extra, color] of [[22, '#47612738'], [13, '#976233'], [8, '#ffe4a6'], [0, surface]]) {
      c.lineWidth = width + extra; c.strokeStyle = color; c.stroke();
    }
  }

  function paving(c, ...rects) {
    // Fill the combined footprint last to erase internal curbs at the joins.
    c.beginPath();
    for (const rect of rects) c.roundRect(...rect);
    c.lineWidth = 15; c.strokeStyle = '#69412574'; c.stroke();
    c.lineWidth = 8; c.strokeStyle = '#ffe4a6'; c.stroke();
    c.fillStyle = patterns.street; c.fill();
  }

  // Stagger the plants and shorten the outer rows to round off the beds.
  function crop(c, plant, name, u, v, cols, rows, size) {
    const dx = size * .79, dy = size * .52;
    const w = cols * dx + 34, h = rows * dy + 22;
    onFloor(c, () => {
      for (const [inset, color] of [[-8, '#648931'], [0, '#ffc16f'], [6, '#a4602e']])
        round(c, u - w / 2 + inset, v - h + inset, w - inset * 2, h - inset * 2, h * .25, color);
    });
    for (let j = rows - 1; j >= 0; j--) {
      const n = cols - Number(cols > 2 && j % 2 === 1);
      for (let i = 0; i < n; i++) {
        const x = u + (i - (n - 1) * .5) * dx;
        const y = v - 21 - j * dy - Math.abs(i - (n - 1) * .5) * 7;
        plant(name, x, y, size * (1 - (i + j) % 3 * .05), (i + j) % 2 === 1);
      }
    }
  }

  function land(c) {
    const m = c.getTransform();
    const x0 = -m.e / m.a, y0 = -m.f / m.d;
    const x1 = x0 + c.canvas.width / m.a, y1 = y0 + c.canvas.height / m.d;
    let seed = 417;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const plants = [];
    function plant(name, u, v, w, flip = false, depth = .92) {
      const [x, y] = project(u, v);
      if (x < x0 - w || x > x1 + w || y < y0 - w * .25 || y > y1 + w * 1.6) return;
      plants.push({ name, u, v, w, flip, depth, y });
    }
    c.fillStyle = patterns.meadow;
    c.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
    const light = c.createRadialGradient(-370, -500, 110, 0, -530, 2400);
    light.addColorStop(0, '#ffe99355'); light.addColorStop(.52, '#ffeb810f'); light.addColorStop(1, '#0c483c66');
    c.fillStyle = light; c.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
    onFloor(c, () => {
      for (let i = 0; i < 420; i++) {
        const x = random() * 5300 - 2650, y = random() * 3500 - 2400, r = random() * 178 + 55;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, i % 3 ? '#fce86c45' : '#35753855'); g.addColorStop(1, '#70863000');
        spot(c, x, y, r, g);
      }
      // The farm lane bends past the windmill and the west entrance. The wider
      // east lane connects the dispatch yard with the existing truck route.
      road(c, 76, patterns.sand, () => {
        c.moveTo(-1069, -5100); c.bezierCurveTo(-1230, -2940, -1555, -1970, -1315, -906);
        c.bezierCurveTo(-1324, -380, -1115, 287, -630, 433);
        c.moveTo(-975, -851); c.bezierCurveTo(-1710, -779, -1842, -240, -2290, -36);
        c.moveTo(-1199, -201); c.quadraticCurveTo(-980, -151, -829, -224);
        c.moveTo(-1380, -1241); c.quadraticCurveTo(-1220, -1221, -1030, -1336);
        c.moveTo(-1375, -1995); c.bezierCurveTo(-916, -2080, 232, -1826, 943, -1970);
        c.moveTo(1060, -5300); c.bezierCurveTo(1100, -2380, 820, -1180, 960, -692);
        c.bezierCurveTo(1069, -302, 1520, 132, 1129, 372);
        c.moveTo(943, -1072); c.quadraticCurveTo(1126, -1033, 1298, -1112);
      });
      paving(c, [-616, 404, 362, 231, 91]);
      road(c, 154, patterns.street, () => {
        c.moveTo(-6000, 1034); c.bezierCurveTo(-2420, 850, -1256, 491, -437, 469);
        c.bezierCurveTo(320, 449, 1180, 417, 1517, 284); c.lineTo(5400, -1035);
      });
      round(c, -610, 457, 350, 134, 38, patterns.street);
    });

    // Break up the tree line around two clearings. Consume the same random
    // samples in world space on both pages, even beyond the detailed centre.
    for (let j = -17; j < 12; j++) for (let i = -23; i < 22; i++) {
      const u = i * 226 + random() * 215, v = j * 207 + random() * 172;
      const w = 275 + random() * 188, type = random(), flip = random() < .5;
      const bank = Math.exp(-(((v + 922) / 1070) ** 2));
      if (u > -1530 - 720 * bank && u < 1440 + 566 * bank &&
        v > -2390 + Math.cos(u * .004) * 77 && v < 986 + 92 * Math.sin(u * .006)) continue;
      if (Math.abs(v - 452 + Math.max(0, u - 1020) * .32) < 224) continue;
      plant(type < .16 ? 'apple' : type < .42 ? 'grove' : 'shadeTree', u, v, w, flip, .88);
    }
    for (let i = 0; i < 300; i++) {
      const x = random() * 4300 - 2120, y = random() * 3180 - 2300, r = 29 + random() * 53;
      if (Math.abs(x) < 720 || y > 218 || x > 905 && x < 1870 || x < -1100 && x > -1510) continue;
      plant(i % 5 ? 'grass' : 'flower', x, y, r, i % 2 === 1);
    }
    // West patchwork fields and a small orchard on the opposite bank.
    crop(c, plant, 'wheat', -1780, -1090, 5, 5, 136);
    crop(c, plant, 'sweetcorn', -1020, -456, 3, 4, 119);
    crop(c, plant, 'berries', -1528, -131, 4, 3, 122);
    crop(c, plant, 'sweetcorn', -813, -2105, 4, 2, 128);
    crop(c, plant, 'wheat', 7, -2103, 6, 2, 127);
    for (const [x, y, w] of [
      [-1664, -1878, 314], [-1974, -1620, 373], [-2083, -886, 386], [-1758, -848, 262],
      [-794, -1056, 158], [-767, -642, 173], [-1440, 199, 338], [-846, 63, 223],
      [1300, -1760, 346], [1441, -1548, 305], [757, -1019, 178], [1925, -698, 289],
      [785, -585, 186], [1658, 53, 301], [785, -169, 182],
      [-1184, 897, 309], [-827, 860, 307], [182, 913, 343], [966, 860, 315], [1310, 825, 362]
    ]) {
      plant(w < 320 ? 'grove' : 'shadeTree', x, y, w, x > 0, .9);
      plant('border', x + w * .26, y + 17, w * .47, x < 0);
    }
    for (const [x, y] of [[1630, -1310], [1850, -1220], [1695, -1070], [1512, -97], [1838, -130]])
      plant('apple', x, y, 229);
    for (const [x, y, w] of [[-782, -1304, 123], [-735, 45, 115], [771, -1219, 147],
      [809, -570, 96], [793, -22, 116], [1054, -14, 149], [-1131, 734, 159]])
      plant('rocks', x, y, w, x > 0);
    for (const [x, y, n] of [[-2005, -1050, 5], [-1130, -416, 3], [-981, -2089, 4], [1583, -977, 4]])
      for (let i = 0; i < n; i++) plant('fence', x + i * 113, y, 118);
    for (const s of [-1, 1]) {
      plant('planter', -434 + s * 131, 604, 124);
      plant('oakRail', -434 + s * 265, 636, 177);
    }
    for (const x of [-1116, -943, -100, 71, 324, 502, 943, 1095]) {
      const y = 646 - x * .045 + Math.max(0, -x - 342) * .13;
      plant('border', x, y, 202, x > 0);
      if (x === -943 || x === 324 || x === 943) plant('flowers', x - 81, y + 7, 105);
    }
    c.save();
    for (const p of plants.sort((a, b) => a.y - b.y)) {
      c.globalAlpha = p.name === 'shadeTree' ? 1 : .92;
      place(c, p.name, p.u, p.v, p.w, p.flip, false, p.depth);
    }
    const haze = c.createRadialGradient(0, -615, 900, 0, -615, 2750);
    haze.addColorStop(0, '#4e916000'); haze.addColorStop(.61, '#42847230'); haze.addColorStop(1, '#25585658');
    c.fillStyle = haze; c.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
    c.restore();
  }

  function steppingStones(c, x, y, n) {
    onFloor(c, () => {
      for (let i = 0; i < n; i++) {
        const u = x + Math.sin(i * 1.4) * 11, v = y + i * 38, w = i % 2 ? 53 : 69;
        round(c, u - w / 2, v, w, 30, 14, '#88653393');
        round(c, u - w / 2, v - 3, w, 27, 13, '#ffe9b5');
        round(c, u - w / 2 + 1, v, w - 2, 25, 12, '#e7bc7d');
      }
    });
  }

  function layers(layer) {
    layer('clearing', c => {
      // Leave space between the hedge and the plot for the construction label.
      steppingStones(c, 0, -12, 3);
      place(c, 'oakRail', -74, -366, 192, false, true);
      place(c, 'oakRail', 74, -366, 192, false, true);
      place(c, 'border', -157, -347, 145);
      place(c, 'flower', 161, -345, 112);
      place(c, 'grass', 183, -24, 69);
    });
    // Each future plot is harvested when it becomes the next construction site.
    for (const [id, name, x, cols, rows, size] of [
      [2, 'berries', -312, 4, 3, 132], [3, 'sweetcorn', 364, 3, 4, 142],
      [4, 'wheat', -339, 4, 4, 121], [5, 'sweetcorn', 303, 4, 3, 132]
    ]) layer('field' + id, c => {
      if (id === 2 || id === 5) place(c, 'apple', x + Math.sign(x) * 170, -302, 211);
      if (id === 3) place(c, 'grove', x - 172, -334, 192);
      crop(c, (...args) => place(c, ...args), name, x, -26, cols, rows, size);
      for (let i = -1; i <= 1; i++) place(c, 'oakRail', x + 119 * i, -4, 153, false, true);
      place(c, id % 2 ? 'border' : 'flower', x + Math.sign(x) * 187, 12, 104);
    }, .72);
    layer('orchard', c => {
      place(c, 'apple', 26, -42, 206);
      place(c, 'border', 73, -6, 176);
      place(c, 'planter', -61, 16, 115);
    });
    layer('mill', c => {
      place(c, 'tower', 0, 0, 222, false, false, .91);
      place(c, 'rocks', -89, 29, 121);
      place(c, 'flowers', 68, 29, 106, true);
    });
    layer('stall', c => {
      place(c, 'cart', 0, 0, 166, true);
      place(c, 'chick', 63, 59, 56);
      place(c, 'chick', -13, 86, 39, true);
    });
    layer('granary', c => {
      place(c, 'silo', 0, 0, 282);
      place(c, 'grain', -116, 39, 119);
      place(c, 'border', 108, 34, 158);
    }, .75);
    layer('glasshouse', c => {
      place(c, 'greenhouse', 0, 0, 294);
      place(c, 'berries', -128, 38, 126);
      place(c, 'berries', 118, 27, 108, true);
    }, .75);
    layer('entrance', c => {
      onFloor(c, () => paving(c, [-202, -110, 400, 295, 76]));
      place(c, 'arch', 0, 0, 261, false, true);
      for (const s of [-1, 1]) place(c, 'planter', s * 148, 54, 112);
    });
    layer('reservoir', c => {
      place(c, 'waterTower', 0, 0, 211);
      place(c, 'border', 57, 23, 187);
    }, .76);
    layer('powerHouse', c => {
      place(c, 'power', 0, 0, 305);
      place(c, 'border', -115, 25, 140);
    }, .76);
    layer('dispatch', c => {
      onFloor(c, () => {
        paving(c, [-337, -133, 713, 440, 74], [-598, 159, 924, 148, 55]);
        for (let x = -524; x < 299; x += 81) round(c, x, 228, 40, 7, 3, '#fff0b5');
        for (const x of [-224, -148, 145, 221]) round(c, x, 82, 6, 62, 3, '#ffecb9');
      });
      place(c, 'depot', 0, 0, 372, false, true);
      place(c, 'pallet', 219, 65, 141);
      place(c, 'boxes', -221, 61, 127);
      for (const s of [-1, 1]) place(c, 'pier', s * 304, 123, 43);
      place(c, 'border', 331, 288, 168);
      place(c, 'planter', -538, 154, 106);
    }, .7, [-760, -480, 1450, 940]);
    layer('freight', c => {
      onFloor(c, () => paving(c, [-220, -85, 453, 214, 53]));
      place(c, 'loading', 0, 0, 289, false, true);
      place(c, 'boxes', 45, 21, 136);
      place(c, 'pallet', -109, 67, 152);
      place(c, 'pier', 184, 84, 43);
    }, .74);
  }
  return { land, layers };
};

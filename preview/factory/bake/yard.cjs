'use strict';

const { createCanvas } = require('@napi-rs/canvas');

// Offline scenery layers. Coordinates here are in the same floor plane as
// the conveyors. Buildings stand upright on that plane, even on the left bank.
module.exports = function createFactoryYard({ draw, spriteHeight, shadow, project, onFloor, round, spot }) {
  const patterns = {};
  const floors = ['oak', 'brick', 'porcelain'];
  const grade = level => Math.floor((level - 1) / 2);
  const edge = l => Math.max(590, l.width + 40);

  function prepare(sheet, meadow, sand) {
    // CanvasPattern keeps a snapshot of the source. Build each pattern once
    // rather than copying every texture on each construction or pan frame.
    const c = meadow.getContext('2d');
    function repeat(name, canvas, scale) {
      const pattern = c.createPattern(canvas, 'repeat');
      pattern.setTransform({ a: scale, b: 0, c: 0, d: scale, e: 0, f: 0 });
      patterns[name] = pattern;
    }
    // Use whole courses only. Sampling across the atlas seam leaves a bright
    // hairline when a wide bay or a long maintenance walk repeats a texture.
    function swatch(name, x, y, w, h, width, height, wash) {
      const tile = createCanvas(width * 2, height * 2);
      const ctx = tile.getContext('2d');
      ctx.drawImage(sheet, x, y, w, h, 0, 0, tile.width, tile.height);
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, tile.width, tile.height);
      repeat(name, tile, .5);
    }
    swatch('oak', 2, 1, 623, 584, 368, 344, '#ffe2aa44');
    swatch('brick', 629, 1, 623, 584, 384, 336, '#ffdeb24a');
    swatch('porcelain', 1, 629, 624, 623, 390, 390, '#eedcc535');
    swatch('street', 628, 630, 625, 582, 351, 279, '#ffd49b42');
    // Calm the grass once, instead of putting a colour filter on every frame.
    c.fillStyle = '#638d7199';
    c.fillRect(0, 0, meadow.width, meadow.height);
    repeat('meadow', meadow, 1);
    repeat('sand', sand, .5);
  }

  function gradient(c, x, y, dx, dy, ...colors) {
    const g = c.createLinearGradient(x, y, x + dx, y + dy);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }

  // The sprite's anchor is at the contact point on the ground. The slight
  // slope follows the facade without shearing upright posts or the chimney.
  function place(c, name, u, v, w, flip = false, slope = false, depth = .945) {
    const [x, y] = project(u, v), h = spriteHeight(name, w);
    c.save();
    c.translate(x, y);
    if (slope) c.transform(1, .075, 0, 1, 0, 0);
    shadow(c, 0, 0, w * .88);
    draw(c, name, 0, (.5 - depth) * h, w, h, 0, flip);
    c.restore();
  }

  // Guard rails stand above the deck. The upright posts and their two
  // horizontal pipes meet even where adjacent bays have different widths.
  function guard(c, x1, y1, x2, y2, wood) {
    const [a, b] = project(x1, y1), [x, y] = project(x2, y2);
    const length = Math.hypot(x - a, y - b);
    const angle = Math.atan2(y - b, x - a);
    for (const height of [18, 48]) {
      c.save(); c.translate(a, b - height); c.rotate(angle);
      pipe(c, 0, 0, length, wood ? 7 : 5, false, wood);
      c.restore();
    }
  }

  function pipe(c, x, y, len, r, vertical = false, wood = false) {
    if (len <= 0) return;
    c.save(); c.translate(x, y);
    if (vertical) c.rotate(Math.PI / 2);
    round(c, 2, -r + 5, len, 2 * r + 1, r, '#54261356');
    const finish = wood ? ['#ffca78', '#ca7430', '#7b3f19'] : ['#873909', '#ffe7a0', '#d17322', '#773011'];
    round(c, 0, -r, len, 2 * r, r, gradient(c, 0, -r, 0, 2 * r, ...finish));
    for (const a of [r, len - r]) {
      round(c, a - r * .5, -r - 2, r, 2 * r + 4, 2, '#813819');
      round(c, a - r * .4, -r - 1, r * .8, 2 * r + 2, 2, gradient(c, 0, -r, 0, 2 * r, '#ffc376', '#fff3b6', '#c47924'));
    }
    c.restore();
  }

  function stud(c, x, y, r = 4) {
    spot(c, x, y + 1, r + 1, '#6b3509');
    spot(c, x, y, r, '#eca947');
    spot(c, x - r * .22, y - r * .34, r * .61, '#fff4ae');
  }

  // A common footing continues below adjacent floors. Internal edges sit
  // flush. Only the street-facing and outside edges have a deep fascia.
  function footing(c, fills, x, y, w, h, industrial) {
    round(c, x + 5, y + 11, w + 6, h + 7, 18, '#44342040');
    round(c, x + 1, y + 8, w, h + 4, 16, industrial ? '#75402d' : '#683519');
    round(c, x, y, w, h + 6, 14, industrial ? '#b95d39' : '#b5763b');
    round(c, x, y, w, h, 13, '#ffde98');
    round(c, x + 4, y + 4, w - 8, h - 9, 10, fills.street);
  }

  function floor(c, fills, x, y, w, h, level, color) {
    const stage = grade(level);
    round(c, x, y, w, h, 11, '#8c5232');
    round(c, x + 2, y + 2, w - 4, h - 4, 9, '#ffdc9c');
    round(c, x + 5, y + 5, w - 10, h - 10, 6, fills[floors[stage]]);
    round(c, x + 5, y + 5, w - 10, h - 10, 6, gradient(c, x, y, 0, h, '#78422544', '#ffe8b700', '#fff6cf15', '#b26c2522'));
    // Enamel inlay on the front sill. Keep the food colour on the trim.
    round(c, x + 6, y + h - 17, w - 12, 14, 5, '#814019');
    round(c, x + 8, y + h - 16, w - 16, 10, 4, color);
    round(c, x + 9, y + h - 16, w - 18, 2, 1, '#fff2b690');
    if (stage === 2) {
      pipe(c, x + 6, y + 10, w - 12, 5);
      for (const u of [x + 9, x + w - 9]) pipe(c, u, y + 8, h - 22, 5, true);
    }
    for (const u of [x + 16, x + w - 16]) {
      round(c, u - 10, y + h - 22, 20, 20, 4, gradient(c, 0, y + h - 22, 0, 20, '#ffec9e', '#bd661f'));
      stud(c, u, y + h - 12, 4);
    }
  }

  // One cradle per machine. The throat is open beneath the real chute(s).
  function cradle(c, l) {
    const { w, front, center, lv, spec } = l;
    const stage = grade(lv), width = w * (stage ? 1.04 : 1.08), x = center - width / 2, y = front - 77;
    const plate = stage === 0 ? '#b27640' : stage === 1 ? '#946639' : '#31626a';
    round(c, x + 3, y + 10, width, 115, 24, '#612d1466');
    round(c, x, y + 5, width, 111, 22, '#773614');
    round(c, x, y, width, 111, 22, gradient(c, 0, y, 0, 111, '#fff1bb', '#d48632', '#ffdc84', '#a75014'));
    round(c, x + 5, y + 5, width - 10, 101, 18, plate);
    round(c, x + 12, y + 9, width - 24, 92, 16, '#4b321d66');
    round(c, x + 19, y + 98, width - 38, 6, 3, spec.trim);
    for (const dx of [x + 15, x + width - 15]) {
      for (const dy of [y + 18, y + 92]) stud(c, dx, dy, 5);
    }
    {
      const path = l.path;
      const u = path.points[0].x, bw = l.belt;
      round(c, u - bw / 2 - 3, front - 18, bw + 6, 43, 7, '#592c18');
      round(c, u - bw / 2 - 2, front - 18, bw + 4, 36, 6, '#e9a542');
    }
  }

  function bay(c, l, early) {
    const { s, y, id, lv, spec, center } = l;
    if (!lv) {
      onFloor(c, () => {
        c.save(); c.translate(s * center, y - 146);
        round(c, -155, -116, 310, 232, 32, '#ffe5a150');
        c.lineWidth = 5; c.strokeStyle = '#fffbccdc'; c.setLineDash([16, 13]); c.stroke();
        c.restore();
      });
      return;
    }
    const outer = edge(l), back = -418, fills = patterns;
    const stage = grade(lv);
    onFloor(c, () => {
      c.save(); c.translate(0, y); c.scale(s, 1);
      footing(c, fills, 0, back, outer, 100 - back, !early);
      floor(c, fills, 53, -380, outer - 67, 466, lv, spec.trim);
      pipe(c, 22, -394, outer - 33, 8, false, stage === 0);
      if (stage > 0) {
        pipe(c, outer - 24, -381, 409, 8, true);
        pipe(c, center, -367, 170, 9, true);
        pipe(c, center, -353, outer - center - 26, 9);
        draw(c, 'valve', center + (outer - center) * .57, -366, 80, 55);
        if (stage === 2) {
          pipe(c, center - 40, -337, 171, 6, true);
          pipe(c, center - 41, -336, outer - center - 7, 6);
        }
      }
      cradle(c, l);
      c.restore();
    });
    // Small props live on the inner part of each station. A distinct ingredient
    // follows the line even when neighbouring machines have different grades.
    const ingredientX = stage === 2 ? 111 : 139;
    place(c, 'supply' + id, s * ingredientX, y - 155, stage === 2 ? 93 : 106);
    if (lv >= 3 && (id === 0 || id === 3 || id === 4)) {
      place(c, 'bench', s * 131, y - 288, 112, false, true);
    } else if (lv >= 2) {
      place(c, 'tools', s * 144, y - 292, 94, s < 0);
    }
    const railX = s * (outer - 9), wood = early && lv < 3;
    guard(c, railX, y - 380, railX, y + 58, wood);
    if (!wood) place(c, 'pier', railX, y - 373, 57, s > 0);
    place(c, wood ? 'oakPost' : 'brickPost', railX, y - 147, wood ? 18 : 31, s > 0);
    place(c, wood ? 'oakPost' : 'pier', railX, y + 58, wood ? 18 : 58, s > 0);
  }

  // Draw connections separately so adjacent bays can have different levels.
  function walk(c, s) {
    const back = -580, fills = patterns;
    onFloor(c, () => {
      c.scale(s, 1);
      footing(c, fills, 0, back, 590, 189, true);
      // A pair of rear service courses remains visible between the bays.
      {
        const overlap = 590;
        round(c, 5, back + 3, overlap - 10, 171, 5, fills.street);
        round(c, 12, back + 12, overlap - 24, 148, 4, '#ffdfa638');
        for (const d of [0, 1, 2]) round(c, 70, back + 12 + d * 15, overlap - 104, 12, 3, d === 0 ? '#8f5639' : '#deb071');
        for (let x = 91; x < overlap - 60; x += 64)round(c, x, back + 27, 2, 26, 1, '#82522b77');
        // Recessed drains and corner caps distinguish the service walkway.
        round(c, overlap - 143, back + 91, 93, 38, 5, '#713e24');
        round(c, overlap - 141, back + 92, 89, 34, 4, '#e4aa5b');
        round(c, overlap - 138, back + 95, 83, 28, 3, '#495655');
        for (let i = 0; i < 10; i++)round(c, overlap - 134 + i * 8, back + 98, 4, 22, 2, '#212b2b');
      }
    });
    guard(c, s * 581, -602, s * 581, -380, false);
  }

  function facade(c, s, style) {
    const side = 590, z = -386;
    if (style === 'back') {
      place(c, 'rail', s * (side - 113), z, 201, false, true);
    } else if (style === 'window') {
      const span = (side - 20) / 2;
      for (let n = 0; n < 2; n++) place(c, 'window', s * span * (n + .5), z, span + 6, false, true);
    } else {
      const metal = style === 'rail', n = metal ? 4 : 7, step = (side - 12) / n;
      for (let i = 0; i < n; i++)place(c, metal ? 'rail' : 'fence', s * (i + .5) * step, z,
        step * (metal ? 1.236 : 1.54), false, true);
    }
  }

  function utility(c, s) {
    onFloor(c, () => {
      round(c, -83, -418, 166, 141, 16, '#744828');
      round(c, -83, -423, 166, 138, 16, '#ca955d');
      pipe(c, -88, -315, 176, 9);
    });
    place(c, s > 0 ? 'boiler' : 'tank', 0, -336, s > 0 ? 177 : 153);
  }

  function spine(c, room) {
    const y = room.top - 46, fills = patterns;
    onFloor(c, () => {
      if (room.count % 2 === 0) {
        round(c, -51, room.top - 380, 102, 349, 2, fills.street);
      }
      round(c, -58, y, 116, 312 - y, 12, '#894628');
      round(c, -54, y + 4, 108, 304 - y, 10, room.count >= 3 ? '#376361' : '#986330');
      round(c, -45, y + 6, 90, 300 - y, 7, '#4d3c32');
      for (const s of [-1, 1]) {
        pipe(c, s * 49, y + 5, 290 - y, 6, true, room.count < 3);
        for (let v = 210; v > y + 22; v -= 82) {
          round(c, s * 49 - 9, v - 7, 18, 14, 3, '#6a3921');
          round(c, s * 49 - 8, v - 7, 16, 11, 2, '#e49737');
          stud(c, s * 49, v - 2, 3);
        }
      }
      for (const line of room.lines) {
        if (!line.lv) continue;
        const x = line.s > 0 ? 28 : -81;
        round(c, x, line.y - 40, 53, 80, 7, '#80431f');
        round(c, x + 3, line.y - 37, 47, 74, 6, '#f5bc58');
        for (const dy of [-31, 31]) stud(c, x + 25, line.y + dy, 4);
      }
    });
  }

  function landing(c, room) {
    const fills = patterns;
    const { pack, store, packLeft, drop, end, count, warehouse } = room;
    const start = -620, right = end;
    // Keep the entrance and loading shelter within the working footprint,
    // including on a narrow portrait display. Both sit beside the machinery.
    const brickGate = count >= 3 || pack >= 3;
    const gate = brickGate ? -440 : -410, gateWidth = brickGate ? 202 : 148;
    const pathLeft = gate - gateWidth / 2, pathRight = gate + gateWidth / 2;
    onFloor(c, () => {
      footing(c, fills, start, 83, right - start, 275, count >= 3);
      floor(c, fills, pathRight, 90, drop - pathRight, 258, pack, '#a53820');
      floor(c, fills, drop, 90, end - drop, 258, store, '#216c67');
      const cobbles = fills.street;
      round(c, pathLeft, 234, gateWidth, 206, 5, cobbles);
      round(c, packLeft - 4, 358, drop - packLeft + 10, 67, 3, cobbles);
      // Inset dock and a paved truck pull-off. Occupied truck paths stay clear.
      if (store >= 3) {
        const padWidth = store >= 4 ? 98 : 132;
        footing(c, fills, end - 5, 132, padWidth, 217, true);
        round(c, end + 1, 170, padWidth - 12, 246, 4, cobbles);
        round(c, end + 1, 362, padWidth - 12, 5, 2, '#fff1b875');
        for (const x of [end + 11, end + padWidth - 20]) {
          round(c, x - 6, 287, 13, 66, 4, '#924c22');
          round(c, x - 3, 287, 7, 62, 3, '#ffd485');
        }
      }
      round(c, drop + 5, 346, end - drop - 5, 87, 10, cobbles);
      for (const x of [drop + 16, end - 19]) {
        round(c, x - 7, 345, 14, 63, 4, '#783f1d'); round(c, x - 5, 346, 10, 60, 3, '#eeae51');
      }
      if (store >= 4) {
        round(c, drop + 14, 369, end - drop - 26, 139, 6, '#85654747');
        for (let i = 0; i < end - drop - 96; i += 55)round(c, drop + 42 + i, 493, 31, 5, 2, '#fff2c9');
      }
      for (const [x, n] of [[pathLeft + 7, gateWidth - 14], [58, 241], [warehouse - 99, 172]]) {
        for (let j = 0; j < 3; j++) {
          round(c, x, 348 + 12 * j, n, 14, 3, '#713419');
          round(c, x, 346 + 12 * j, n, 10, 3, pack >= 3 ? '#efc17f' : '#d3904a');
        }
      }
      if (pack >= 3) {
        for (const [x, len] of [[pathRight + 18, -pathRight - 100], [103, 262]]) {
          pipe(c, x, 114, len, 8);
          for (const u of [x + 9, x + len - 9]) {
            pipe(c, u, 114, 38, 8, true);
            stud(c, u, 114, 8);
          }
        }
      }
    });
    place(c, brickGate ? 'gate' : 'farmGate', gate, 333, gateWidth, false, true);
    if (count >= 3) {
      place(c, 'hydrangea', pathLeft - 46, 329, 101);
      place(c, 'pier', end + 9, 336, 57, true);
    }
    if (pack > 1) place(c, 'pallet', pathRight + 71, 173, 91);
    if (store >= 3) {
      if (store >= 4) place(c, 'loading', end - 44, 224, 174, false, true);
      place(c, 'pallet', end + (store >= 4 ? -4 : 57), store >= 4 ? 286 : 263, 97);
    }
  }

  function countryside(c, section) {
    const fills = patterns;
    const m = c.getTransform();
    const x0 = -m.e / m.a, y0 = -m.f / m.d;
    const x1 = x0 + c.canvas.width / m.a, y1 = y0 + c.canvas.height / m.d;
    let seed = 417;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    if (section === 'land') {
      c.fillStyle = fills.meadow;
      c.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
      const light = c.createRadialGradient(-370, -500, 110, 0, -530, 2220);
      light.addColorStop(0, '#ffe99350');
      light.addColorStop(.5, '#e9dc610a');
      light.addColorStop(1, '#0c483c70');
      c.fillStyle = light; c.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
    }
    const plants = [];
    function plant(name, u, v, w, flip = false, depth = .91) {
      const [x, y] = project(u, v);
      if (x < x0 - w || x > x1 + w || y < y0 - w * .25 || y > y1 + w * 1.6) return;
      plants.push({ name, u, v, w, flip, depth, y });
    }

    if (section === 'land') {
      onFloor(c, () => {
        function road(width, surface, path) {
          c.beginPath(); path(); c.lineJoin = 'round';
          for (const [extra, color] of [[28, '#47612738'], [14, '#78562f99'], [9, '#ffe1a3'], [0, surface]]) {
            c.lineWidth = width + extra; c.strokeStyle = color; c.stroke();
          }
        }
        road(108, fills.sand, () => {
          c.moveTo(1100, -5300); c.bezierCurveTo(1055, -2500, 866, -1420, 1054, -774);
          c.bezierCurveTo(1210, -283, 1540, 216, 1129, 372);
        });
        road(79, fills.sand, () => {
          c.moveTo(-1069, -5100); c.bezierCurveTo(-1477, -2133, -1023, -1475, -1263, -619);
          c.bezierCurveTo(-1413, -65, -1306, 181, -461, 492);
        });
        road(154, fills.street, () => {
          c.moveTo(-6000, 1034); c.bezierCurveTo(-2420, 850, -1256, 491, -437, 469);
          c.bezierCurveTo(320, 449, 1180, 417, 1517, 284); c.lineTo(5400, -1035);
        });
        // Irregular lawn patches and small wildflowers are concentrated away
        // from the paving, in the clearings rather than a uniform wallpaper.
        for (let i = 0; i < 260; i++) {
          const x = random() * 3200 - 1550, y = random() * 3100 - 2180;
          if (y > 250 && y < 640) continue;
          const r = random() * 137 + 41;
          const g = c.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, i % 3 ? '#fee86635' : '#3a7d3835'); g.addColorStop(1, '#6b933600');
          spot(c, x, y, r, g);
        }
      });
      // Keep the landscape stable as plots are cleared. Random samples are
      // consumed in world space, independent of the camera and building level.
      for (let j = -16; j < 10; j++) {
        for (let i = -21; i <= 20; i++) {
          const x = i * 212 + random() * 146, y = j * 205 + random() * 139;
          const w = 257 + random() * 205, fruit = random() < .12, flip = random() < .5;
          if (x > -1590 && x < 1440 && y > -2600 && y < 935) continue;
          if (Math.abs(y - 452 + Math.max(0, x - 1020) * .32) < 221) continue;
          plant(fruit ? 'apple' : 'shadeTree', x, y, w, flip, .88);
        }
      }
      for (let i = 0; i < 240; i++) {
        const x = random() * 2760 - 1380, y = random() * 2800 - 2190, r = random() * 36 + 28;
        if ((x > -690 && x < 693 && y > -1920) || y > 255 || x > 808 && x < 1380 || x < -1120) continue;
        plant(i % 5 === 0 ? 'flower' : 'grass', x, y, r, i % 2 === 1);
      }
      for (const [x, y, w] of [
        [-1464, -2000, 366], [-1004, -1912, 330], [-978, -1504, 354], [-963, -1140, 266],
        [-1086, -553, 318], [-1020, 69, 295], [-949, 142, 238], [-883, 214, 166],
        [1256, -1800, 412], [1188, -1472, 316], [1210, -1160, 368], [815, -844, 248],
        [1487, -609, 396], [970, -375, 312], [1523, -83, 310],
        [-1154, 949, 341], [-906, 897, 410], [-579, 984, 314], [666, 952, 429], [1100, 867, 331]
      ]) {
        plant('shadeTree', x, y, w, x > 0, .875);
        if (w > 300) plant('rocks', x + w * .28, y + 45, w * .47, x < 0);
      }
      for (const [x, y, w] of [[-782, -1352, 161], [-817, -869, 122], [-734, 48, 172],
      [724, -1219, 133], [798, -552, 174], [791, -27, 134], [-449, 699, 193], [444, 670, 161]])
        plant('rocks', x, y, w, x > 0);
      // West field, windmill and farm cart. Keep the road to the east clear
      // for the loading dock, with a smaller strip of meadow by the warehouse.
      const millX = -916, millY = -457;
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 2; i++)plant('maize', -1012 + i * 177, -929 + j * 144, 203, i === 1);
      }
      for (let i = 0; i < 4; i++)plant('fence', -1084 + i * 113, -612, 118);
      plant('tower', millX, millY, 222, false, .91);
      plant('rocks', millX - 89, millY + 29, 142);
      plant('flowers', millX + 68, millY + 29, 106, true);
      plant('cart', -816, 300, 167, true);
      plant('chick', -742, 353, 55);
      plant('chick', -798, 384, 39, true);
      for (let i = 0; i < 12; i++) {
        const x = -670 + 124 * i, y = -2060 + 21 * Math.sin(i * 3);
        plant('maize', x, y, 181, i % 2 === 1);
        plant('fence', x, y + 28, 128);
      }
      for (let i = -9; i < 10; i++) {
        const x = i * 117, y = 645 - x * .045 + Math.max(0, -x - 337) * .12;
        if (i === -5 || i === -4 || i === 6) continue;
        plant(i % 4 === 0 ? 'hedge' : 'fence', x, y, 122);
        if (i % 3 === 0) plant('bush', x + 15, y + 54, 144);
      }
    } else if (section === 'orchard') {
      plant('apple', 981, 195, 228);
      plant('rocks', 897, 271, 150);
    } else {
      // Unopened plots remain agricultural land. Never paint over a build pad.
      const id = section;
      const sign = id % 2 ? 1 : -1, z = 0;
      for (let i = 0; i < 3; i++)for (let j = 0; j < 2; j++)
        plant('maize', sign * (158 + i * 161), z - 214 + 147 * j, 188, i === 1);
      for (let i = 0; i < 4; i++)plant('fence', sign * (147 + 116 * i), z + 8, 121);
      plant('rocks', sign * 562, z + 12, 105);
    }
    c.save();
    for (const p of plants.sort((a, b) => a.y - b.y)) {
      c.globalAlpha = ['shadeTree', 'tower', 'cart', 'chick'].includes(p.name) ? 1 : .88;
      place(c, p.name, p.u, p.v, p.w, p.flip, false, p.depth);
    }
    c.restore();
  }

  return { prepare, countryside, bay, walk, facade, utility, landing, spine };
};

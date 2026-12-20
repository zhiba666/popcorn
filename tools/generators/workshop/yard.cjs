'use strict';

const { createCanvas } = require('@napi-rs/canvas');

// Offline scenery layers. Coordinates here are in the same floor plane as
// the conveyors. Buildings stand upright on that plane, even on the left bank.
module.exports = function createFactoryYard({ draw, spriteHeight, shadow, project, onFloor, round, spot, gradient }) {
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

  // The sprite's anchor is at the contact point on the ground. The slight
  // slope follows the facade without shearing upright posts or the chimney.
  function place(c, name, u, v, w, flip = false, slope = false, depth = .945, h = spriteHeight(name, w)) {
    const [x, y] = project(u, v);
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
    const finish = wood ? ['#ad5116', '#ffda85', '#ef9d3d', '#8c4010'] : ['#993c0a', '#fff197', '#ffb619', '#d97007', '#81300c'];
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
    round(c, x + 7, y + h - 16, w - 14, 11, 5, '#ffbe50');
    round(c, x + 9, y + h - 15, w - 18, 9, 4, color);
    round(c, x + 9, y + h - 15, w - 18, 9, 4, gradient(c, 0, y + h - 15, 0, 9, '#fff4d492', '#ffffff00', '#74200948'));
    if (stage === 2) {
      pipe(c, x + 6, y + 10, w - 12, 5);
      for (const u of [x + 9, x + w - 9]) pipe(c, u, y + 8, h - 22, 5, true);
    }
    for (const u of [x + 16, x + w - 16]) {
      round(c, u - 10, y + h - 22, 20, 20, 4, gradient(c, 0, y + h - 22, 0, 20, '#ffec9e', '#bd661f'));
      stud(c, u, y + h - 12, 4);
    }
  }

  // The painted trays already include their top plane. Project only their
  // centres, keeping the faces upright and the lighting the same on both banks.
  function platform(c, name, u, v, w, h) {
    const [x, y] = project(u, v);
    c.save();
    c.transform(1, .05, 0, 1, x, y);
    draw(c, 'shadow', 2, h * .40, w * 1.32, h * .74);
    draw(c, name, 0, 0, w, h);
    c.restore();
  }

  function steps(c, x, y, w, cream) {
    const h = Math.min(78, w * .42);
    draw(c, 'shadow', x + 2, y + h * .9, w * 1.37, h * .6);
    draw(c, cream ? 'creamSteps' : 'oakSteps', x, y + h / 2, w, h);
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
        pipe(c, center, -335, outer - center - 26, 9);
        draw(c, 'valve', center + (outer - center) * .57, -348, 80, 55);
        if (stage === 2) {
          pipe(c, center - 40, -315, 149, 6, true);
          pipe(c, center - 41, -314, outer - center - 7, 6);
        }
      }
      c.restore();
    });
    const baseW = l.w + 42;
    platform(c, 'base' + id, s * center, y + l.front + 15 - 5 * stage, baseW, Math.min(120, baseW * .36));
    // Small props live on the inner part of each station. A distinct ingredient
    // follows the line even when neighbouring machines have different grades.
    const ingredientX = stage === 2 ? 111 : 139;
    place(c, 'supply' + id, s * ingredientX, y - 155, stage === 2 ? 93 : 106);
    const railX = s * (outer - 9), wood = early && lv < 3;
    guard(c, railX, y - 380, railX, y + 58, wood);
    if (!wood) place(c, 'pier', railX, y - 373, 37, s > 0);
    place(c, wood ? 'oakPost' : 'brickPost', railX, y - 147, wood ? 31 : 35, s > 0);
    place(c, wood ? 'oakPost' : 'pier', railX, y + 58, wood ? 31 : 38, s > 0);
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
        steps(c, 276, back - 16, 224, true);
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
      // Overlap the rounded brick edges, including the narrow courses by the glass.
      const span = (side - 18) / 2;
      place(c, 'window', s * span * 1.5, z, span + 20, false, true, .96, 196);
      place(c, 'window', s * span * .5, z, span + 20, false, true, .96, 215);
    } else {
      const metal = style === 'rail', n = 4, step = (side - 12) / n;
      for (let i = 0; i < n; i++) place(c, metal ? 'rail' : 'oakRail', s * (i + .5) * step, z,
        step * (metal ? 1.33 : 1.26), false, true);
    }
  }

  function utility(c, s) {
    platform(c, 'palletBase', 0, -326, 189, 75);
    place(c, s > 0 ? 'boiler' : 'tank', 0, -336, s > 0 ? 177 : 153);
  }

  function spine(c, room, packY) {
    // Keep a continuous bed between stations. The branch disks cover the joins.
    const y = room.top - 48, height = packY + 29 - y;
    onFloor(c, () => {
      if (room.count % 2 === 0) round(c, -51, room.top - 380, 102, 349, 2, patterns.street);
      round(c, -47, y + 7, 98, height, 47, '#64311769');
      round(c, -47, y, 94, height, 46, '#853d1d');
      round(c, -45, y + 2, 90, height - 5, 44, gradient(c, -45, y, 90, 0, '#f9c763', '#a85c1b', '#e69829'));
      round(c, -41, y + 6, 82, height - 12, 40, '#835023');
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
    const padWidth = store >= 4 ? 98 : store === 3 ? 132 : 0;
    onFloor(c, () => {
      footing(c, fills, start, 83, right - start, 275, count >= 3);
      floor(c, fills, pathRight, 90, drop - pathRight, 258, pack, '#a53820');
      floor(c, fills, drop, 90, end - drop, 258, store, '#216c67');
      const cobbles = fills.street;
      round(c, pathLeft, 234, gateWidth, 206, 5, cobbles);
      round(c, packLeft - 4, 358, drop - packLeft + 10, 67, 3, cobbles);
      // Inset dock and a paved truck pull-off. Occupied truck paths stay clear.
      if (store >= 3) {
        footing(c, fills, end - 5, 132, padWidth, 217, true);
        round(c, end + 1, 170, padWidth - 12, 246, 4, cobbles);
        round(c, end + 1, 362, padWidth - 12, 5, 2, '#fff1b875');
        for (const x of [end + 11, end + padWidth - 20]) pipe(c, x, 287, 66, 7, true);
      }
      round(c, drop + 5, 346, end - drop - 5, 87, 10, cobbles);
      for (const x of [drop + 16, end - 19]) pipe(c, x, 345, 63, 7, true);
      if (store >= 4) {
        round(c, drop + 14, 369, end - drop - 26, 139, 6, '#85654747');
        for (let i = 0; i < end - drop - 96; i += 55)round(c, drop + 42 + i, 493, 31, 5, 2, '#fff2c9');
      }
      steps(c, gate, 329, gateWidth, brickGate);
      steps(c, 178, 323, 226, pack >= 3);
      steps(c, warehouse, 323, 178, store >= 3);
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
      place(c, 'pier', end + (padWidth ? padWidth - 17 : 9), 336, 37, true);
    }
    if (pack > 1) place(c, 'pallet', pathRight + 71, 173, 91);
    if (store >= 3) {
      if (store >= 4) place(c, 'loading', end - 44, 224, 174, false, true);
      place(c, 'pallet', end + (store >= 4 ? -4 : 57), store >= 4 ? 286 : 263, 97);
    }
  }

  return { prepare, patterns, bay, walk, facade, utility, landing, spine, platform, place };
};

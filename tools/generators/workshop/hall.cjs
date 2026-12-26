'use strict';

// Each workshop shell is baked in world coordinates with a transparent border.
module.exports = ({ draw, shadow, round, gradient, spot }) => {
  const tau = 2 * Math.PI, bronze = '#84452c', iron = '#315462';
  const plots = [[-730, 170, 1050], [-730, 730, 1120], [-965, 965, 1150]];
  const hGrad = (c, x, w, ...colors) => gradient(c, x, 0, w, 0, ...colors);
  const vGrad = (c, y, h, ...colors) => gradient(c, 0, y, 0, h, ...colors);

  function paint(c, fill, edge, width) {
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(); }
  }
  function path(c, pts, fill, edge, width = 2) {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x, y);
    if (fill) c.closePath();
    paint(c, fill, edge, width);
  }
  function oval(c, x, y, rx, ry, fill, edge, width = 2) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, tau);
    paint(c, fill, edge, width);
  }
  function glow(c, x, y, rx, ry, color) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    spot(c, 0, 0, 1, g);
    c.restore();
  }
  function seeded(seed) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  function ornament(c, name, x, y, width, flip) {
    shadow(c, x - 2, y, width * .76);
    draw(c, name, x, y - width * .35, width, undefined, 0, flip);
  }

  function planter(c, x, y, width) {
    c.save(); c.translate(x, y); c.scale(width / 80, width / 80);
    glow(c, 5, 4, 51, 20, '#803f21aa');
    path(c, [[-23, -29], [23, -29], [18, -1], [11, 3], [-12, 3], [-18, -1]],
      hGrad(c, -23, 46, '#b35330', '#ffa256', '#e6773e', '#a3492b'), bronze, 2.5);
    round(c, -27, -37, 54, 15, 6, bronze);
    round(c, -25, -35, 50, 10, 4, '#f69a57');
    oval(c, 0, -34, 25, 6, '#96472d', '#ffbd78', 3);
    for (const [dx, dy, tilt, color] of [
      [0, -58, .05, '#63aa40'], [-13, -55, -.58, '#8dc944'], [15, -52, .66, '#407e41'],
      [-21, -45, -.93, '#7abb42'], [4, -50, .28, '#9cce43'], [18, -44, 1.01, '#70b036']
    ]) {
      c.save(); c.translate(dx, dy); c.rotate(tilt);
      oval(c, 0, 0, 9, 20, vGrad(c, -18, 36, color, '#388453'), '#356437', 2.2);
      path(c, [[-4, 2], [-4, -8], [-2, -13]], null, '#effd8b94', 2);
      c.restore();
    }
    c.restore();
  }

  function crate(c, x, y, width) {
    c.save(); c.translate(x, y); c.scale(width / 76, width / 76);
    glow(c, 4, -6, 56, 22, '#6d3d24ab');
    path(c, [[-36, -55], [2, -38], [2, 0], [-36, -17]], vGrad(c, -48, 44, '#f9bf68', '#d68440'), bronze, 2.4);
    path(c, [[2, -38], [36, -56], [36, -17], [2, 0]], '#bf6b36', bronze, 2.4);
    path(c, [[-36, -55], [-2, -72], [36, -56], [2, -38]], '#ffde94', bronze, 2.4);
    path(c, [[-22, -62], [-12, -67], [26, -51], [26, -36], [15, -31], [15, -46]], '#fff1c2', '#a3683e', 1.5);
    path(c, [[-29, -42], [-14, -35], [-14, -25], [-29, -32]], '#fff9da');
    c.restore();
  }

  function railPost(c, x, y, stage) {
    const wood = stage === 0;
    round(c, x - 15, y - 7, 30, 11, 4, '#63361e');
    round(c, x - 13, y - 39, 26, 40, 6, wood ? bronze : iron);
    const palette = wood ? ['#a0522b','#fbb65c','#bc6328','#703923'] : ['#367568','#97cfac','#428c79','#22484a'];
    round(c, x - 10, y - 35, 20, 32, 4, hGrad(c, x - 10, 20, ...palette));
    brassBand(c, x, y - 36, 25, 7);
    oval(c, x, y - 38, 14, 7, '#ffe19a', '#73432a', 2.5);
    oval(c, x, y - 38, 8, 4, '#ec9c2d');
    oval(c, x - 3, y - 40, 5, 2, '#fff2b0');
  }

  function steps(c, y, stage) {
    // The stair crest covers the floor transition and the bottom meets the
    // central path. The front edge of both warehouses stays above the landing.
    glow(c, 7, y + 72, 163, 42, '#653f22ad');
    draw(c, stage < 2 ? 'oakStair' : 'marbleStair', 0, y + 33, 251, 109);
    for (const side of [-1, 1]) {
      const x = side * 121;
      railPost(c, x, y - 2, stage);
      if (stage < 2) continue;
      round(c, x - 16, y - 57, 32, 65, 7, '#63341e');
      round(c, x - 13, y - 55, 26, 60, 6,
        hGrad(c, x - 13, 26, '#347168', '#91d3bf', '#31877a', '#135653'));
      brassBand(c, x, y - 8, 33, 8);
      brassBand(c, x, y - 52, 33, 8);
      if (stage === 3) {
        glow(c, x, y - 77, 64, 64, '#ffe66cbe');
        oval(c, x, y - 72, 21, 24, vGrad(c, y - 94, 42, '#fffbbc', '#ffe56c', '#f0a32f'), '#743d25', 4);
        oval(c, x - 6, y - 81, 7, 9, '#fffede');
        brassBand(c, x, y - 96, 15, 6);
      } else {
        oval(c, x, y - 55, 18, 9, '#ffdc85', bronze, 3);
        oval(c, x, y - 56, 11, 5, '#ffc737');
      }
    }
  }

  function oakDeck(c, x, y, width, height) {
    const rand = seeded(2781);
    c.save();
    round(c, x, y, width, height, 5, '#985435');
    c.clip();
    const rows = Math.ceil(height / 52), step = height / rows;
    for (let i = 0; i < rows; i++) {
      const t = y + step * i;
      for (let a = x - 121 * (i % 2); a < x + width; a += 242) {
        const tone = rand() > .5 ? '#edaa5d' : '#e4994d';
        round(c, a + 1, t + 1, 240, step - 2, 4, vGrad(c, t, step, '#ffdb8a', tone, '#ce7635'));
        round(c, a + 3, t + 2, 235, 3, 1.5, '#ffeca285');
        for (let k = 0; k < 4; ++k) {
          const v = t + step * (.22 + k * .18);
          c.beginPath();
          c.moveTo(a + 12, v);
          c.bezierCurveTo(a + 44, v + rand() * 13 - 7, a + 177, v + rand() * 20 - 11, a + 227, v);
          paint(c, null, k % 2 ? '#983e212a' : '#ffefa15c', 1.7);
        }
        if (rand() < .45) {
          const knot = a + 51 + 134 * rand();
          oval(c, knot, t + step * .56, 14, 4, '#b961303e', '#b9613042', 1.4);
          oval(c, knot - 1, t + step * .56, 6, 2, '#b6602a78');
        }
        for (const u of [a + 9, a + 232]) {
          spot(c, u, t + step / 2, 3, '#854e29');
          spot(c, u - .5, t + step / 2 - .5, 2.2, '#ffdb76');
        }
      }
    }
    c.restore();
  }

  function productionFloor(c, stage, left, right, depth) {
    if (stage === 0) {
      oakDeck(c, left, 0, right - left, depth);
      c.save();
      round(c, left + 67, 155, right - left - 134, depth - 284, 53, '#974e26');
      round(c, left + 71, 159, right - left - 142, depth - 292, 49, '#ffecae');
      round(c, left + 84, 172, right - left - 168, depth - 318, 38, '#ad6b42');
      round(c, left + 87, 175, right - left - 174, depth - 324, 35, '#ffecc3');
      c.clip();
      paving(c, left, right, depth, false);
      mosaic(c, -424, 722, false);
      c.restore();
      return;
    }
    paving(c, left, right, depth, false);
    // Warm and cool tile fields organise the wings without tracing false belts.
    const apron = 899;
    for (const side of [-1, 1]) {
      const ink = side < 0 ? '#c87332' : '#468979';
      const tint = side < 0 ? '#ffab493f' : '#62c7b643';
      const highlight = side < 0 ? '#fff6dc' : '#f6ffec';
      const width = right - 51;
      const x = side < 0 ? -width - 12 : 12;
      round(c, x, 157, width, apron - 157, 47, vGrad(c, 157, apron - 157, tint, '#fff7d638', tint));
      paint(c, null, ink + '81', 4);
      c.beginPath(); c.roundRect(x + 9, 166, width - 18, apron - 175, 40);
      paint(c, null, highlight + 'ce', 10);
      const seamX = side * (right - 47);
      for (let y = 242; y < apron - 52; y += 104) {
        path(c, [[seamX, y - 12], [seamX + 9, y], [seamX, y + 12], [seamX - 9, y]],
          ink + '99', highlight, 2);
      }
    }
    if (stage === 1) mosaic(c, 463, 747, true);
    // A separate loading apron runs along the south wall on the large floor.
    if (stage === 2) {
      round(c, left + 26, apron + 19, right - left - 52, depth - apron - 48, 40,
        vGrad(c, apron + 19, 179, '#efa7614a', '#c4782e38'));
      paint(c, null, '#ad542b8c', 5);
      for (let x = left + 79; x < right - 57; x += 68) {
        round(c, x, apron + 25, 44, 6, 3, '#fff2bc');
      }
    }
  }

  function paving(c, left, right, depth, circular) {
    const rand = seeded(501);
    c.fillStyle = vGrad(c, 0, depth, '#e7b373', '#ffebc5', '#fff3d8', '#f2d4a7', '#e8b97f');
    c.fillRect(left, 0, right - left, depth);
    glow(c, -143, 360, 940, 767, '#fffbe594');
    if (circular) {
      glow(c, 870, 770, 865, 840, '#85c5a880');
      glow(c, -892, 680, 730, 837, '#ffbc607a');
    }
    c.save();
    if (circular) {
      c.translate(0, 708);
      c.scale(1, .69);
      c.rotate(Math.PI / 4);
    }
    const step = circular ? 80 : 72;
    for (let n = -27; n < 28; n++) {
      const z = step * n;
      for (const [k, color] of [[0, '#ad73403b'], [2, '#fff8deaa']]) {
        path(c, [[z + k, -1600], [z + k, 1600]], null, color, 1.8);
        path(c, [[-1600, z + k], [1600, z + k]], null, color, 1.8);
      }
      for (let m = -27; m < 28; m++) {
        const y = m * step;
        if (rand() < .45) {
          c.fillStyle = rand() > .5 ? '#fffbee40' : '#cf975219';
          c.fillRect(z + 1, y + 1, step - 2, step - 2);
        }
        if (n % 2 === 0 && m % 2 === 0) {
          path(c, [[z, y - 6], [z + 6, y], [z, y + 6], [z - 6, y]], '#bd7f3838', '#fff7cfba', 1.7);
        }
      }
    }
    c.restore();
  }

  // Wall bays shear along the floor perimeter, keeping the jambs vertical.
  // Each pane is drawn against its own sky to keep reflections inside the arch.
  function arch(c, x, y, w, h) {
    c.beginPath();
    c.moveTo(x, y + h);
    c.ellipse(x + w / 2, y + h * .47, w / 2, h * .47, 0, Math.PI, tau);
    c.lineTo(x + w, y + h);
    c.closePath();
  }

  function windowBay(c, a, b, h, index, stage) {
    const dx = b[0] - a[0], dy = b[1] - a[1], w = Math.hypot(dx, dy);
    c.save();
    c.transform(dx / w, dy / w, 0, 1, ...a);
    // Buttercream plaster, recessed teal panelling, and a double oak sill.
    round(c, -2, -h, w + 4, h, 1, vGrad(c, -h, h, '#955132', '#edb369', '#ffe6ac', '#fff3ce', '#d18c47'));
    round(c, -1, -42, w + 2, 46, 1, vGrad(c, -42, 45, '#513224', '#754028', '#bd7138', '#68361c'));
    if (stage === 0) {
      oakDeck(c, -1, -36, w + 2, 30);
    } else {
      round(c, -1, -35, w + 2, 30, 1, vGrad(c, -35, 30, '#255452', '#48a18c', '#75c1a4', '#3d796b'));
      round(c, 19, -29, w - 38, 20, 5, '#b7e6b9');
      round(c, 19, -30, w - 38, 19, 5, vGrad(c, -30, 20, '#245451', '#448e7e', '#70b39c'));
    }
    round(c, 9, -44, w - 18, 10, 4, bronze);
    round(c, 10, -44, w - 20, 8, 3, vGrad(c, -44, 8, '#fff3bb', '#ffc46b', '#b76432'));

    const ww = w - 48, hh = h - (stage === 2 ? 86 : 75), top = -hh - 44;
    arch(c, 16, top - 8, ww + 16, hh + 8);
    paint(c, vGrad(c, top - 8, hh + 8, '#ffca74', '#97502c', '#ec9f4b'), bronze, 3);
    arch(c, 22, top - 2, ww + 4, hh + 2);
    paint(c, iron, '#ffe29b', 2);
    c.save();
    arch(c, 25, top + 1, ww - 2, hh - 1);
    c.clip();
    c.fillStyle = vGrad(c, top, hh, '#458ea9', '#81cfe0', '#beeee0', '#fff4bc');
    c.fillRect(24, top, ww, hh);
    const cloudX = (index % 2 ? .31 : .68) * w;
    for (const [dx, dy, r] of [[-16, 3, 11], [0, 0, 16], [21, 5, 13]]) {
      oval(c, cloudX + dx, top + hh * .44 + dy, r, r * .67, '#fffef3cb');
    }
    for (let x = 19; x < w; x += 18) {
      oval(c, x, -42, 22, 12 + 6 * Math.sin(index + x * .19), '#98c788');
    }
    for (const [f, stripe] of [[.28, .15], [.49, .04], [.75, .13]]) {
      const x = w * f;
      path(c, [[x + 19, top], [x + 19 + stripe * w, top], [x - 38 + stripe * w, -43], [x - 38, -43]], '#ffffff65');
    }
    const bars = stage === 2 ? [[10, '#29444b'], [5, '#7caa9d']] : [[7, '#744228ab'], [4, '#ffedac']];
    for (const [width, color] of bars) {
      const y = top + hh * .5;
      path(c, [[24, y], [w - 24, y]], null, color, width);
      if (stage === 2) {
        for (let i = -2; i <= 2; i++)
          path(c, [[w / 2 + i * ww / 6, -44], [w / 2 + i * ww / 6, top]], null, color, width);
        continue;
      }
      for (const s of [-1, 1]) path(c, [[w / 2 + s * ww * .18, -44], [w / 2 + s * ww * .18, y],
        [w / 2 + s * ww * .29, top]], null, color, width);
    }
    c.restore();

    const cornice = stage === 2 ? ['#fff3b5', '#68bcb0', '#25716d', '#316260']
      : ['#ffe3a1', '#de8743', '#b3552b', '#e38438'];
    round(c, -1, -h, w + 2, 22, 1, '#723a24');
    round(c, -1, 3 - h, w + 2, 15, 1, vGrad(c, 3 - h, 15, ...cornice));
    if (stage === 0) {
      // A gathered striped valance softens the four small workshop windows.
      const pitch = (w - 20) / 9;
      for (let j = 0; j < 9; j++) {
        const u = 10 + pitch * j, v = 16 - h;
        const colors = j % 2 ? ['#fffbe0', '#ffeabe', '#e4b774'] : ['#ff9764', '#ea5736', '#b32a22'];
        c.beginPath(); c.moveTo(u, v); c.lineTo(u + pitch, v);
        c.lineTo(u + pitch, v + 15);
        c.quadraticCurveTo(u + pitch / 2, v + 37, u, v + 15);
        c.closePath();
        paint(c, vGrad(c, v, 28, ...colors), '#81401f', 1.8);
      }
    } else if (stage === 1) {
      const tint = a[0] < 0 ? '#dc6538' : '#3f9e8d';
      round(c, 0, 21 - h, w, 8, 2, tint);
      // A continuous copper return pipe follows the two tiled wings.
      const span = w / 3;
      for (let i = 0; i < 3; i++) {
        const valve = i === 1 && (index === 2 || index === 7);
        draw(c, valve ? 'pipeValve' : 'pipeCoupling', (i + .5) * span, valve ? -31 : -20, span + 3);
      }
    } else if (stage === 2) {
      // Steel beam, stiffeners and the triangular glazed sawtooth ridge.
      path(c, [[0, -h + 1], [w * .82, -h - 40], [w, 1 - h]],
        vGrad(c, -h - 40, 42, '#75bed7', '#b6f1ea', '#f5f8ce'), iron, 6);
      for (const f of [.26, .53, .79]) {
        path(c, [[w * f, -h], [w * f + 8, -h - 49 * f]], null, iron, 5);
      }
      round(c, 2, -h, w - 4, 5, 2, '#ffe491');
      for (const f of [.08,.29,.5,.71,.92]) {
        oval(c, w * f, 13 - h, 4, 4, '#f6c560', '#294752', 1.6);
      }
    } else {
      c.beginPath(); c.moveTo(0, 8 - h);
      c.bezierCurveTo(.17 * w, -h - 26, .83 * w, -h - 26, w, 8 - h);
      c.quadraticCurveTo(w / 2, 27 - h, 0, 8 - h);
      paint(c, vGrad(c, -h - 18, 36, '#c6f3da', '#47bd9c', '#237877'), '#754224', 3);
      path(c, [[0, 11 - h], [w * .45, 21 - h], [w * .55, 21 - h], [w, 11 - h]], null, '#ffe28c', 3);
    }
    c.restore();
  }

  function brassBand(c, x, y, width, height) {
    const l = x - width / 2;
    round(c, l - 2, y - 2, width + 4, height + 5, 4, '#67331f');
    round(c, l, y, width, height, 3, hGrad(c, l, width, '#d57918', '#fff2a0', '#fabc3b', '#e2811d', '#ffc94c'));
    round(c, l + 3, y, width * .57, 1.8, 1, '#fff9c4');
  }

  function windows(c, points, stage) {
    const h = [141, 179, 194, 179][stage];
    for (let i = 1; i < points.length; ++i) windowBay(c, points[i - 1], points[i], h, i, stage);
    points.forEach(([x, y], index) => {
      c.save();
      c.translate(x, y);
      if (stage === 3) c.scale(Math.min(1, .48 + Math.sin(Math.PI * index / (points.length - 1))), 1);
      const steel = stage === 2;
      const trim = steel ? ['#276062', '#9ce6c7', '#3b8b7d', '#1d535c'] : ['#8f5029', '#ffcb73', '#c36931', '#733720'];
      round(c, -14, -h - 4, 28, h + 11, 8, '#6b3825');
      round(c, -11, -h, 22, h + 4, 7, hGrad(c, -11, 22, ...trim));
      if (stage !== 0) {
        round(c, -15, -45, 30, 53, 7, iron);
        round(c, -12, -42, 24, 46, 5, hGrad(c, -12, 24, '#447367', '#a2dec3', '#328878', '#165055'));
      }
      if (steel) {
        round(c, -19, -h - 6, 38, 24, 5, iron);
        for (const s of [-1, 1]) {
          if (s < 0 && !index || s > 0 && index === points.length - 1) continue;
          path(c, [[s * 13, 80 - h], [s * 74, 19 - h]], null, iron, 12);
          path(c, [[s * 13, 80 - h], [s * 74, 19 - h]], null, '#7bbca0', 6);
        }
      }
      if (stage === 3 && index % 2 === 0)
        oval(c, 0, -h - 8, 10, 13, hGrad(c, -10, 20, '#ffda56', '#fff6b2', '#d98018'), bronze, 3);
      brassBand(c, 0, 5 - h, 29, 10);
      brassBand(c, 0, -44, 28, 7);
      if (index % 2 === 0) {
        // Brass wall lamps. Small warm halos against the cool sky.
        glow(c, 0, -81, 50, 64, '#ffe570ce');
        round(c, -11, -93, 22, 30, 8, bronze);
        round(c, -8, -92, 16, 26, 8, vGrad(c, -91, 26, '#f89226', '#fff595', '#ffd44e'));
        oval(c, -2, -78, 4, 9, '#ffffdb');
        oval(c, 0, -94, 12, 8, '#368c76', '#5c361b', 2.5);
        brassBand(c, 0, -94, 28, 4);
        brassBand(c, 0, -66, 18, 4);
      }
      c.restore();
    });
  }

  // A muted inlay fills the unused lower apron of the first two halls. The
  // graphic is below the tile glaze rather than a freestanding machine site.
  function mosaic(c, x, y, rice) {
    c.save();
    c.translate(x, y);
    c.scale(1, .72);
    const ink = rice ? '#559583' : '#c57436', light = '#fff4ce';
    c.globalAlpha = .38;
    oval(c, 0, 0, 149, 149, null, ink, 4);
    oval(c, 0, 0, 140, 140, null, light, 8);
    oval(c, 0, 0, 126, 126, null, ink, 2.5);
    for (let i = 0; i < 32; ++i) {
      c.rotate(tau / 32);
      path(c, [[0, -145], [6, -138], [0, -131], [-6, -138]], ink);
    }
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.beginPath(); c.moveTo(12, 95);
      c.bezierCurveTo(50, 94, 117, 46, 89, -41);
      paint(c, null, ink, 4);
      for (let i = 0; i < 6; ++i) {
        c.save(); c.rotate(.97 - i * .26);
        c.translate(88, -17); c.rotate(.63);
        oval(c, 12, 3, 6, 16, ink);
        c.restore();
      }
      c.restore();
    }
    if (rice) {
      oval(c, 0, -36, 58, 30, light, ink, 5);
      for (const y of [-26, -3, 20, 43]) {
        c.beginPath();
        c.ellipse(0, y, 58, 30, 0, 0, Math.PI);
        paint(c, null, ink, 11);
      }
      for (const x of [-19, 0, 19]) oval(c, x, -36, 5, 9, ink);
    } else {
      c.beginPath(); c.moveTo(-66, -19);
      c.bezierCurveTo(-82, -35, -70, -55, -47, -54);
      c.bezierCurveTo(-47, -78, -28, -86, -12, -75);
      c.bezierCurveTo(4, -105, 37, -90, 37, -65);
      c.bezierCurveTo(62, -74, 79, -41, 65, -19);
      paint(c, light, ink, 7);
      c.beginPath(); c.moveTo(-32, -37);
      c.bezierCurveTo(-37, -48, -16, -63, -6, -49);
      c.bezierCurveTo(2, -61, 27, -52, 25, -37);
      paint(c, null, ink, 6);
      path(c, [[-65, -13], [-47, 65], [47, 65], [65, -13]], light, ink, 6);
      for (const x of [-1, 0, 1]) {
        path(c, [[x * 42 - 12, -13], [x * 31 - 8, 65], [x * 31 + 8, 65], [x * 42 + 12, -13]], ink);
      }
      round(c, -73, -21, 146, 11, 5, ink);
    }
    c.restore();
  }

  function wrappingTable(c, x, y, side) {
    c.save();
    c.translate(x, y);
    c.scale(-side, 1);
    const color = side < 0 ? '#c64826' : '#218374';
    glow(c, 0, -3, 128, 36, '#763719a6');
    // Spool of printed paper on a wooden packing bench, with one folded sheet.
    for (const dx of [-81, 81]) {
      round(c, dx - 10, -48, 20, 54, 4, '#713c21');
      round(c, dx - 7, -47, 14, 48, 3, hGrad(c, dx - 7, 14, '#fbc278', '#93461a'));
      brassBand(c, dx, -6, 18, 5);
    }
    round(c, -97, -67, 194, 48, 9, bronze);
    round(c, -94, -57, 188, 35, 6, vGrad(c, -57, 35, '#8f421d', '#bb622e', '#eea04b'));
    round(c, -93, -70, 186, 37, 7, '#ffcb74');
    round(c, -70, -60, 69, 35, 3, '#fff0c3');
    for (let a = -66; a < -4; a += 19) round(c, a, -60, 9, 35, 1, color);
    round(c, -72, -87, 74, 35, 12, '#84452c');
    round(c, -70, -84, 70, 30, 9, vGrad(c, -84, 30, '#d2783e', '#fff1ae', '#bd5723'));
    for (let a = -65; a < -4; a += 19) {
      round(c, a, -84, 9, 30, 2, color);
      round(c, a, -77, 9, 5, 2, '#ffffff78');
    }
    oval(c, -70, -69, 10, 16, '#ffe097', bronze, 3);
    oval(c, -70, -69, 5, 8, bronze);
    crate(c, 43, -38, 65);
    c.restore();
  }

  function furnishings(c, stage, left, right, depth) {
    if (stage === 0) {
      ornament(c, 'bench', -575, 119, 163);
      ornament(c, 'cornSacks', -454, 138, 132);
      ornament(c, 'bush', -651, 144, 82);
      ornament(c, 'tools', -640, 693, 115);
      planter(c, -656, 769, 83);
      ornament(c, 'pallet', -556, 984, 166);
      ornament(c, 'hydrangea', -642, 997, 108);
      wrappingTable(c, -309, 980, -1);
      crate(c, -433, 992, 75);
      return;
    }
    for (const side of [-1, 1]) {
      const x = side < 0 ? left : right;
      const prop = (name, dx, y, size) => ornament(c, name, x - side * dx, y, size, side > 0);
      const sacks = side < 0 ? 'cornSacks' : 'grain';
      prop(sacks, 248, 123, 112);
      wrappingTable(c, side * 315, depth - 91, side);
      if (stage === 1) {
        prop('bench', 128, 109, 144);
        prop('bush', 75, 140, 73);
        prop('pallet', 172, depth - 82, 151);
        prop('hydrangea', 92, depth - 63, 102);
        crate(c, x - side * 240, depth - 60, 67);
      } else {
        prop(side < 0 ? 'boiler' : 'boilerTank', 125, 110, 156);
        prop('tools', 119, 773, 128);
        prop(sacks, 89, 836, 95);
        prop('pallet', 450, depth - 70, 144);
        prop(side < 0 ? 'loadingShed' : 'freight', 211, depth - 85, 201);
      }
    }
  }

  function rectangle(c, stage) {
    const [l, r, d] = plots[stage];
    const w = r - l, corners = [[l + 43, 0], [r - 43, 0], [r, 43], [r, d - 43],
      [r - 43, d], [l + 43, d], [l, d - 43], [l, 43]];
    const plate = (depth, fill, edge, width) => path(c, corners.map(([x, y]) => [x, y + depth]), fill, edge, width);
    plate(35, '#6c522444', '#63462920', 16);
    plate(27, '#a25530', bronze, 4);
    plate(21, '#d28a47', '#ffc475');
    for (let x = l + 61; x < r - 48; x += 54) {
      path(c, [[x, d + 2], [x, d + 24]], null, '#8a442c', 3);
      spot(c, x + 9, d + 14, 2.8, '#ffe6a2');
    }
    c.save();
    plate(0, '#ffe39b', '#935231', 5);
    c.clip();
    productionFloor(c, stage, l, r, d);
    for (const side of [-1, 1]) {
      const x = side < 0 ? l : r;
      c.fillStyle = hGrad(c, x, -side * 116, '#8f462669', '#ad632a1a', '#ad632a00');
      c.fillRect(x, 0, -side * 116, d);
    }
    round(c, l, 0, w, 180, 0, vGrad(c, 0, 180, '#8c411e55', '#ab613000'));
    round(c, l, d - 87, w, 87, 0, vGrad(c, d - 87, 87, '#934d2400', '#85412361'));
    const count = [4, 8, 7][stage], pane = (w - 86) / count;
    c.save(); c.transform(1, 0, .38, 1, 0, 0);
    const rays = vGrad(c, 12, 318, '#fff7bf68', '#fff6cb54', '#fff7ce00');
    for (let i = 0; i < count; i++) {
      const x = l + 43 + i * pane + 20;
      glow(c, x + pane / 2 - 20, 125, 175, 244, '#fff7c656');
      for (let j = 0; j < 3; j++) {
        const width = (pane - 40) / 3;
        round(c, x + j * width, 22, width - 6, 318, 12, rays);
      }
    }
    c.restore();
    c.restore();

    // Thick cutaway walls with a brass service pipe between teal stanchions.
    for (const side of [-1, 1]) {
      const x = side < 0 ? l : r;
      const returnEdge = (inset, lift, width, color) => {
        const u = x - side * inset;
        path(c, [[x - 43 * side, -lift], [u, 43 - lift], [u, d - 43 - lift],
          [x - 43 * side, d - lift], [side * 120, d - lift]], null, color, width);
      };
      returnEdge(20, 19, 3, '#ae663e');
      returnEdge(16, 16, 6, '#fff0bf');
      returnEdge(0, 2, 22, '#693722');
      returnEdge(0, 3, 18, stage === 2 ? '#2a605d' : '#b96a31');
      returnEdge(0, 6, 14, stage === 2 ? '#97bfac' : '#ffcf79');
      returnEdge(0, 9, 10, stage === 2 ? '#368076' : '#e29a53');
      returnEdge(0, 18, 10, '#703721');
      returnEdge(0, 19, 6, '#ffa439');
      returnEdge(0, 21, 2, '#fff59f');
      for (let i = 0; i <= 7; i++) railPost(c, x, 43 + (d - 86) * i / 7, stage);
      const n = Math.round((Math.abs(x) - 163) / 145);
      for (let i = 0; i < n; i++) railPost(c, x - side * (43 + (Math.abs(x) - 163) * i / n), d, stage);
    }
    windows(c, Array.from({ length: count + 1 }, (_, i) => [l + 43 + pane * i, 0]), stage);
    furnishings(c, stage, l, r, d);
    steps(c, d, stage);
  }

  function medallion(c) {
    c.save(); c.translate(0, 708); c.scale(1, 300 / 420);
    oval(c, 5, 26, 423, 422, '#99412240');
    oval(c, 0, 17, 420, 420, '#bd703f', bronze, 4);
    oval(c, 0, 5, 420, 420, '#f3a950', '#ffdda0', 4);
    oval(c, 0, 0, 420, 420, vGrad(c, -420, 840, '#f5be6a', '#ffda84', '#ffce70'), '#b96838', 3);
    oval(c, 0, 0, 410, 410, '#fff2c2', '#fffce6', 5);
    c.lineCap = 'butt';
    for (let i = 0; i < 36; i++) {
      c.rotate(tau / 36);
      c.beginPath();
      c.arc(0, 0, 382, .008, tau / 36 - .008);
      paint(c, null, i % 3 ? '#f3c16d' : '#67b599', 35);
      if (i % 3 === 0) {
        c.save();
        c.rotate(tau / 72);
        path(c, [[370, 0], [382, -11], [395, 0], [382, 11]], '#fff1aa', '#43867d', 2.5);
        c.restore();
      }
    }
    oval(c, 0, 0, 354, 354, '#fff3d4', '#e8ae64', 4);
    const sun = Array.from({ length: 32 }, (_, i) => {
      const r = i % 2 ? 134 : 309;
      return [Math.cos(i * tau / 32) * r, Math.sin(i * tau / 32) * r];
    });
    path(c, sun, '#ffe19a');
    oval(c, 0, 0, 173, 173, '#ffe7a4');
    c.restore();
    for (const x of [-1, 1]) {
      ornament(c, 'hydrangea', x * 307, 620, 103, x === 1);
      planter(c, x * 326, 809, 74);
    }
  }

  function clockTower(c) {
    // Keep the recognisable face and foot above the base machines' plaques
    // even at minimum zoom. The tower is decorative and has no hit target.
    glow(c, 10, 532, 142, 36, '#81371a83');
    oval(c, 0, 517, 122, 32, '#9a4d27', bronze, 3);
    oval(c, 0, 509, 122, 31, '#f2aa40', '#ffeeb5', 4);
    oval(c, 0, 505, 113, 27, '#ffde94');
    draw(c, 'clockLandmark', 0, 406, 205);
  }

  function circle(c) {
    const rx = 1010, ry = 690, cy = 708;
    for (const [dy, color, edge, width] of [
      [38, '#7e532c60', '#5235191f', 17], [27, '#b56841', bronze, 4],
      [20, '#db9350', '#f8bf72', 3], [5, '#fbc477', bronze, 4], [0, '#ffeda9', '#975c2c', 3]
    ]) oval(c, 0, cy + dy, rx, ry, color, edge, width);
    c.save(); c.clip();
    paving(c, -rx, rx, cy + ry, true);
    oval(c, 0, cy, rx - 13, ry - 10, null, '#fff0cd', 8);
    oval(c, 0, cy, rx - 20, ry - 16, null, '#d39352', 3);
    for (const side of [-1, 1]) {
      const trim = side < 0 ? '#eba443' : '#5eb5a0';
      path(c, [[0, cy], [side * 248, 37]], null, trim, 2);
      path(c, [[0, cy], [side * 234, 1378]], null, trim, 2);
      for (const r of [563, 692]) {
        c.beginPath();
        c.ellipse(0, cy, r, r * .65, 0, side < 0 ? 1.95 : -1.19, side < 0 ? 4.33 : 1.19);
        paint(c, null, '#fff7dc', 10);
        paint(c, null, trim, 3);
      }
    }
    c.restore();
    // An odd number of bays centres a pane, leaving the corn sign free.
    const panels = Array.from({ length: 20 }, (_, i) => {
      const angle = Math.PI + i * Math.PI / 19;
      return [Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
    });
    windows(c, panels, 3);
    for (const side of [-1, 1]) {
      const arc = (y, color, width) => {
        c.beginPath();
        c.ellipse(0, cy + y, rx, ry, 0, side < 0 ? 1.69 : 0, side < 0 ? Math.PI : 1.452);
        paint(c, null, color, width);
      };
      arc(0, bronze, 15); arc(-1, '#ffb753', 8);
      arc(-10, iron, 9); arc(-13, '#93ceaf', 3);
      // Leave the last two plinths on each side clear of the post caps.
      for (const a of [0, .14, .28, .42, .56, .68, .86, 1.00, 1.12, 1.37]) {
        railPost(c, side * rx * Math.cos(a), cy + ry * Math.sin(a), 3);
      }
    }
    steps(c, cy + ry, 3);
    medallion(c);
    clockTower(c);
  }

  function interior(c, stage) {
    c.save();
    c.lineJoin = c.lineCap = 'round';
    if (stage === 3) circle(c);
    else rectangle(c, stage);
    c.restore();
  }

  return { interior };
};

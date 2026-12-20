// Nine-slice panels and vector glyphs. Text is drawn by native Cocos labels.
const { Path2D } = require('@napi-rs/canvas');
const paths = {
  "undo": "M9 4 3 10l6 6M4 10h10a7 7 0 0 1 7 7v2",
  "pause": "M8 5v14M16 5v14",
  "play": "M6 4v16l14-8Z",
  "hide": "M2 12q10-15 20 0-10 15-20 0Z",
  "show": "M3 3l18 18M8 6q8-4 14 6l-3 4M5 8l-3 4q6 9 14 6",
  "plus": "M4 12h16M12 4v16",
  "minus": "M4 12h16",
  "fit": "M9 3H4v5m16 0V3h-5M4 16v5h5m6 0h5v-5",
  "up": "m3 18 9-7 9 7v5l-9-6-9 6zm0-10 9-7 9 7v5l-9-6-9 6z",
  "done": "m3 13 6 6L21 5"
};

module.exports = function controls({ bitmap, add, round, spot }) {
  function gradient(c, y, h, ...colors) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function panel(name, r, layers) {
    const w = 2 * r + 12, h = w + 4;
    add(name, bitmap(w * 2, h * 2, c => {
      c.scale(2, 2);
      round(c, 1, 4, w - 2, w, r, '#4f2912bd');
      for (const [inset, ...colors] of layers) {
        round(c, inset, inset, w - inset * 2, w - inset * 2, Math.max(1, r - inset),
          colors.length === 1 ? colors[0] : gradient(c, inset, w - inset * 2, ...colors));
      }
    }), undefined, (r + 5) * 2);
  }
  panel('wooden', 22, [[0, '#612a0e'], [2, '#ffe699', '#e99b45', '#af5114'], [4, '#71310d'], [5, '#bd7035', '#91451e', '#6e3013']]);
  panel('card', 23, [[0, '#662d0b'], [2, '#ffcc66'], [4, '#883a0d'], [7, '#ffed9d'], [9, '#e69e44'], [11, '#fffee2', '#fff1c6', '#ffdb97']]);
  panel('tile', 12, [[0, '#683212'], [2, '#fffdea', '#fff1be', '#e3a54d'], [4, '#fffde6', '#ffe4a1']]);
  panel('lit', 12, [[0, '#fff99c'], [3, '#7b3907'], [5, '#fffcd5', '#ffdf45', '#fa9805']]);
  panel('gold', 16, [[0, '#743307'], [2, '#fffbcf', '#ffdd49', '#e57b04'], [4, '#fff18a', '#ffb625']]);
  panel('green', 17, [[0, '#553213'], [2, '#d9ff8c', '#8dda32', '#178027'], [4, '#a2eb4d', '#60c733', '#3cb03b', '#24902c']]);
  panel('maxed', 17, [[0, '#53452a'], [2, '#ffffc1', '#90ae66'], [4, '#a6c884', '#548752']]);
  for (const [name, from, to] of [
    ['pin', '#9b4e25', '#5c2a0e'], ['chosen', '#2a9173', '#095447'], ['build', '#78cb39', '#228832'],
    ['toast', '#553016', '#382311']]) {
    panel(name, 13, [[0, '#683007'], [2, '#ffe280'], [4, from, to]]);
  }
  add('round', bitmap(112, 112, c => {
    spot(c, 56, 60, 52, '#633113'); spot(c, 56, 53, 52, '#71350e');
    spot(c, 56, 53, 48, gradient(c, 5, 95, '#ffffab', '#ed9f39', '#c87c27'));
    spot(c, 56, 51, 42, gradient(c, 9, 84, '#fffce2', '#fff0c1', '#f5d388'));
    spot(c, 56, 48, 40, gradient(c, 9, 80, '#fffef0', '#ffe6a9'));
  }));
  for (const [name, d] of Object.entries(paths)) {
    add(name, bitmap(96, 96, c => {
      c.scale(4, 4);
      c.lineCap = c.lineJoin = 'round';
      c.lineWidth = name === 'pause' ? 5 : name === 'up' ? 1.2 : 3;
      c.strokeStyle = name === 'up' ? '#81500b' : name === 'done' ? '#fffce2' : '#743814';
      c.fillStyle = name === 'up' ? '#ffe44d' : '#743814';
      const path = new Path2D(d);
      if (name === 'play' || name === 'up') c.fill(path);
      c.stroke(path);
      if (name === 'hide' || name === 'fit') spot(c, 12, 12, name === 'fit' ? 3 : 4, '#743814');
    }));
  }
  for (const [name, from, to] of [['bar', '#9c582b', '#ba7944'], ['progress', '#fff986', '#ffb301'], ['level', '#a45828', '#833f1d']])
    add(name, bitmap(36, 36, c => {
      round(c, 0, 0, 36, 36, 14, '#733b10');
      round(c, 2, 2, 32, 32, 12, gradient(c, 0, 36, from, to));
    }), undefined, 16);
  add('arrowhead', bitmap(42, 24, c => {
    c.fillStyle = '#ffdf78';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(42, 0); c.lineTo(21, 24); c.fill();
  }));
  add('vignette', bitmap(512, 512, c => {
    const g = c.createRadialGradient(256, 256, 200, 256, 256, 367);
    g.addColorStop(0, '#142f2400'); g.addColorStop(.6, '#183b261b'); g.addColorStop(1, '#112d2260');
    c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  }));
};

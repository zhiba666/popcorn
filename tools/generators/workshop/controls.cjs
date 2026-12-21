// Nine-slice panels and effects used by the workshop.
module.exports = function controls({ bitmap, add, round }) {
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
  for (const [name, from, to] of [
    ['pin', '#9b4e25', '#5c2a0e'], ['build', '#78cb39', '#228832']
  ]) {
    panel(name, 13, [[0, '#683007'], [2, '#ffe280'], [4, from, to]]);
  }
  for (const [name, from, to] of [['bar', '#9c582b', '#ba7944'], ['progress', '#fff986', '#ffb301']])
    add(name, bitmap(36, 36, c => {
      round(c, 0, 0, 36, 36, 14, '#733b10');
      round(c, 2, 2, 32, 32, 12, gradient(c, 0, 36, from, to));
    }), undefined, 16);
  add('vignette', bitmap(512, 512, c => {
    const g = c.createRadialGradient(256, 256, 200, 256, 256, 367);
    g.addColorStop(0, '#142f2400'); g.addColorStop(.6, '#183b261b'); g.addColorStop(1, '#112d2260');
    c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  }));
};

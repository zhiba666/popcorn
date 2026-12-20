'use strict';

// Follow the cargo route in floor coordinates, including the bend under each chute.
module.exports = function createConveyor({ gradient, round, spot }) {
  const gold = ['#ffed92', '#ffbd29', '#ffdc56', '#e7800f'];

  function chevron(c, x, y, size) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    c.beginPath();
    c.moveTo(-5, -9); c.lineTo(6, 0); c.lineTo(-5, 9);
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.lineWidth = 9; c.strokeStyle = '#193f3b'; c.stroke();
    c.lineWidth = 6; c.strokeStyle = gradient(c, 0, -9, 0, 18, ...gold); c.stroke();
    c.restore();
  }

  function conveyor(c, path, width) {
    const { length, points, at } = path;
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'butt';

    // A rounded gold lip over a deeper caramel-coloured side wall.
    function ribbon(w, dy, color) {
      c.beginPath();
      for (const p of points) c.lineTo(p.x, p.y + dy);
      c.lineWidth = w; c.strokeStyle = color; c.stroke();
    }
    ribbon(width + 9, 9, '#68341445');
    ribbon(width + 6, 6, '#773014');
    ribbon(width + 3, 5, '#be5617');
    ribbon(width + 4, 0, '#823710');
    const [x0, y0] = at(0), [x1, y1] = at(length);
    ribbon(width + 1, 0, '#fff19c');
    ribbon(width - 2, 0, gradient(c, x0, y0, x1 - x0, y1 - y0,
      '#eb8513', '#ffc12b', '#fff39e', '#ffae0f', '#ed820b', '#ffdd56', '#f1940c'));
    ribbon(width - 6, 0, '#d4790e');
    ribbon(width - 9, 0, '#ffcf4e');
    ribbon(width - 12, 0, '#6c3419');
    ribbon(width - 15, 0, '#143837');

    // Sample both ends of each slat so it fans out on the outer radius.
    function frame(d) {
      const [x, y] = at(d), a = at(d - 5), b = at(d + 5);
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const u = Math.sin(angle), v = Math.cos(angle);
      return { x, y, angle, edge: r => [x - u * r, y + v * r] };
    }
    const count = Math.round(length / 21), pitch = length / count, r = (width - 18) / 2;
    for (let i = 0; i < count; i++) {
      const a = frame(i * pitch + 1), b = frame((i + 1) * pitch - 1);
      const [x, y] = a.edge(-r), [u, v] = a.edge(r);
      c.beginPath();
      c.moveTo(x, y); c.lineTo(...b.edge(-r)); c.lineTo(...b.edge(r)); c.lineTo(u, v);
      c.fillStyle = gradient(c, x, y, u - x, v - y, '#245653', '#528e84', '#48877e', '#39776f', '#225854');
      c.fill();
      c.strokeStyle = '#163e3d75'; c.lineWidth = 1.5; c.stroke();
      c.beginPath(); c.moveTo(...a.edge(2 - r)); c.lineTo(...a.edge(r - 2));
      c.strokeStyle = '#bcf6dd81'; c.lineWidth = 2; c.stroke();
    }

    // A few broad cuffs on the two rails leave the centre free for the food.
    for (let d = 64; d < length - 50; d += 126) {
      const { x, y, angle } = frame(d);
      c.save(); c.translate(x, y); c.rotate(angle);
      for (const side of [-1, 1]) {
        const y = (width / 2 - 2.5) * side;
        round(c, -8, y - 7, 16, 15, 5, '#863e18');
        round(c, -7, y - 6, 14, 12, 4, gradient(c, -7, y, 14, 0, '#ce620d', ...gold));
        spot(c, -2, y - 1, 2, '#fff8bd');
      }
      c.restore();
    }
    for (let d = 86; d < length - 69; d += 168) {
      const { x, y, angle } = frame(d);
      c.save(); c.translate(x, y); c.rotate(angle);
      chevron(c, 0, 0, .82);
      c.restore();
    }
    c.restore();
  }

  // The two branches meet on the same disk. Its arrow always faces the packer.
  function junction(c) {
    spot(c, 0, 4, 44, '#763017');
    spot(c, 0, 0, 44, '#8d3c12');
    spot(c, 0, 0, 42, '#fff49b');
    spot(c, 0, 1, 41, gradient(c, -25, -32, 50, 64, '#da6510', ...gold, '#f9b22c'));
    spot(c, 0, 0, 35, '#873c14');
    spot(c, 0, 0, 33, gradient(c, 0, -33, 0, 66, '#195554', '#55a898', '#227269'));
    c.save(); c.rotate(Math.PI / 2);
    chevron(c, -7, 0, 1.08); chevron(c, 8, 0, 1.08);
    c.restore();
  }

  return { conveyor, junction };
};

'use strict';

// Both the straight runs and the elliptical line use the simulation's distance
// samples. The opposite line is reflected when drawn in WorkshopView.
module.exports = function createConveyor({ gradient, round, spot }) {
  const ink = '#652e14';
  const gold = ['#a85111', '#f7a124', '#fff8b1', '#ffcd4d', '#e9800a', '#ac4b0f'];

  function rivet(c, x, y, r) {
    spot(c,x,y+.45,r,ink);
    spot(c,x,y,r-.85,gradient(c,x-r*.5,y-r,r,2*r,'#fffdd5','#ffdb63','#ef890a','#9f440b'));
    spot(c,x-r*.23,y-r*.4,r*.29,'#fffde2');
  }

  // Striped brass spindle, with its axis along the local y axis.
  function roller(c, half, radius) {
    const r = radius;
    round(c,-r-2,-half-1,2*r+4,2*half+2,4,'#432520');
    round(c,-r,-half,2*r,2*half,3,gradient(c,-r,0,2*r,0,...gold));
    for (const y of [-half+6, half-9]) {
      round(c,-r,y,2*r,3,1,'#793509');
      round(c,-r,y+2,2*r,1,1,'#fff199');
    }
    round(c,-r*.32,-half+10,r*.26,2*half-20,1,'#ffffdcba');
  }

  function bearing(c, x, y, r) {
    spot(c,x,y,r+1.65,ink);
    spot(c,x,y,r,gradient(c,x-r/2,y-r,r,2*r,'#fff8b8','#ffc03c','#e1760b','#af4a11'));
    spot(c,x,y+.25,r*.72,'#76371b');
    spot(c,x,y+1,r*.61,'#125251');
    rivet(c,x,y,r*.45);
  }

  // A raised arrow inlaid in the running surface. The belt tread itself is
  // drawn at runtime so the animated seams never cross a baked copy.
  function arrow(c) {
    c.beginPath();
    c.moveTo(-5,-9); c.lineTo(5,0); c.lineTo(-5,9);
    c.strokeStyle='#192232'; c.lineWidth=9; c.stroke();
    c.strokeStyle=gradient(c,0,-10,0,20,'#fff0a0','#ffc853','#edad35');
    c.lineWidth=5.5; c.stroke();
  }

  function conveyor(c, path, width) {
    const { length, points, at } = path;
    const half = width/2, rail = half-3, bed = half-9;
    c.save();
    c.lineJoin='round'; c.lineCap='round';

    function frame(d) {
      const [x,y] = at(d), a=at(d-5), b=at(d+5);
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      return {x,y,angle,nx:-Math.sin(angle),ny:Math.cos(angle)};
    }
    const stations = points.map(p => frame(p.d));
    function stripe(offset, dy, w, color) {
      c.beginPath();
      for (const p of stations) c.lineTo(p.x+p.nx*offset,p.y+p.ny*offset+dy);
      c.lineWidth=w; c.strokeStyle=color; c.stroke();
    }

    // Enamel side casing. Its lower edge stays below the belt even on the
    // return leg of the ring, where the sign of the normal has reversed.
    stripe(0,14,width+12,'#71341019');
    stripe(0,13,width+7,'#78371442');
    stripe(0,11,width+5,ink);
    stripe(0,10,width+2,'#803713');
    stripe(0,9,width+2,'#e9880d');
    stripe(0,8,width+2,'#13504b');
    stripe(0,6,width+2,'#159684');
    stripe(0,5,width+2,'#12635c');
    stripe(0,3,width+3,ink);
    stripe(0,0,width+5,ink);
    stripe(0,0,width+2,'#ffdd6a');
    stripe(0,0,width-2,'#dd7414');
    stripe(0,0,width-7,'#114f4b');
    stripe(0,0,width-11,'#237a73');
    stripe(0,0,width-15,'#1e333a');

    // The rubber apron is shaded across the route. A band on the centre
    // line keeps the surface continuous where the straight joins the bend.
    c.lineCap='butt';
    stripe(0,0,bed*2+2,'#162536');
    for (let r=bed;r>0;r--) {
      const value = Math.round(49*Math.sqrt(1-r/bed));
      stripe(0,0,2*r,`rgb(${31+value},${47+value},${65+value})`);
    }

    // Machined rails catch narrow reflections. Give the inward edge a
    // dark bevel to set the flat carrying surface below the guard.
    for (const side of [-1,1]) {
      const edge = (r,w,color) => stripe(side*(rail+r),0,w,color);
      edge(0,10,ink);
      edge(0,7.5,'#ae5110');
      edge(.7,5.5,'#f69e14');
      edge(1,3.6,'#ffcb3b');
      edge(1.3,1.65,'#fff8b2');
      edge(-3,1.15,'#ffbe2a');
    }
    c.lineCap='round';
    const count = Math.round(length/114), pitch = length/count;
    // The elliptical route's chutes approach at an angle. Leave the
    // outward edge clear for the two bearings on each discharge roller.
    const ports = (path.ports ?? []).filter(d=>d>=0).map(d=>length-d);
    for (let i=0;i<=count;i++) {
      const end = i===0 || i===count;
      const {x,y,angle} = frame(i*pitch);
      c.save(); c.translate(x,y); c.rotate(angle);
      if (end) {
        roller(c,bed+3,9);
        c.save();
        if (i===count) c.scale(-1,1);
        for (const [x,h] of [[-19,14],[-14,21]]) {
          round(c,x-1.5,1-h/2,3,h,1.5,'#56b699');
          round(c,x-1.5,-h/2,3,h,1.5,'#142e32');
        }
        c.restore();
      } else arrow(c);
      for (const side of [-1,1]) {
        if (!end) {
          if (side<0 && ports.some(d=>Math.abs(d-i*pitch)<49)) continue;
          const y=side*rail;
          round(c,-12,y-6,24,12,4,ink);
          round(c,-10.5,y-4.6,21,9.2,3,gradient(c,-11,0,22,0,...gold));
        }
        bearing(c,0,side*rail,end?9:6.5);
      }
      c.restore();
    }
    c.restore();
  }

  // A separate gravity chute for each installed machine. Local +y points
  // towards the main line, with the discharge roller over the near rail.
  function chute(c) {
    c.save(); c.translate(45,0);
    c.lineJoin='round'; c.lineCap='round';
    round(c,-33,11,66,168,12,'#66311330');
    round(c,-31,5,62,171,10,ink);
    round(c,-29,7,58,166,9,'#0a6359');
    round(c,-24,8,48,163,6,'#783817');
    round(c,-21,9,42,159,5,gradient(c,-21,0,42,0,
      '#b4784a','#f5cd91','#fff5c5','#ffe4ad','#f7d597','#bd7948'));
    round(c,-19,12,38,152,4,gradient(c,0,10,0,145,'#63260a99','#63260a00','#fff7cc44'));
    for (const side of [-1,1]) {
      const x=25*side;
      round(c,side*16-1,18,2,141,1,'#fffacf98');
      round(c,x-6,8,12,164,5,ink);
      round(c,x-4.5,9,9,161,4,gradient(c,x-4.5,0,9,0,...gold));
      round(c,x-2,23,1.5,117,1,'#fff6c4');
      round(c,x-8,143,16,27,6,ink);
      round(c,x-6.5,144.5,13,23,5,gradient(c,x-7,0,14,0,'#174444','#5dd5b9','#149a8a','#0c645c'));
      rivet(c,x,150,3.8);
    }
    c.save(); c.translate(0,125); c.rotate(Math.PI/2);
    c.beginPath();
    c.moveTo(-7,-11); c.lineTo(4,0); c.lineTo(-7,11);
    c.strokeStyle='#fffbcc'; c.lineWidth=9; c.stroke();
    c.strokeStyle='#78502b'; c.lineWidth=7; c.stroke();
    c.strokeStyle='#159080'; c.lineWidth=4.5; c.stroke();
    c.restore();
    for (const y of [15,165]) {
      c.save(); c.translate(0,y); c.rotate(Math.PI/2);
      roller(c,22,7);
      for (const side of [-1,1]) bearing(c,0,25*side,9);
      c.restore();
    }
    c.restore();
  }

  return { conveyor, chute };
};

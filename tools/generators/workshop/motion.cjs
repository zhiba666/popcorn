'use strict';

const { Path2D } = require('@napi-rs/canvas');

// Each sprite has a four-pixel clear border. Keep the silhouettes and
// reflections broad enough for moving parts seen at overview scale.
module.exports = function motion({gradient, round, spot}) {
  const ink = '#55200a';
  const gold = ['#9a3c0c','#ffb021','#fff6a5','#ffc542','#c9610b','#ffcd51','#99421b'];
  const lacquer = ['#ffb79f','#ff5643','#df171e','#ae0911','#6e0c0f'];
  const brass = (c,x,w) => gradient(c,x,0,w,0,...gold);

  function radial(c,x,y,r,...colors) {
    const g = c.createRadialGradient(x,y,0,x,y,r);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }

  function path(c,d,fill,edge,width=2.5) {
    const p = new Path2D(d);
    if(fill) { c.fillStyle=fill; c.fill(p); }
    if(edge) {
      c.lineJoin='round'; c.lineCap='round';
      c.lineWidth=width; c.strokeStyle=edge; c.stroke(p);
    }
  }

  function rivet(c,x,y,r) {
    spot(c,x,y,r,ink);
    spot(c,x,y-.5,r*.8,radial(c,x-r*.22,y-r*.37,r,'#ffffd5','#ffcc40','#ed840b','#a93b05'));
    spot(c,x-r*.27,y-r*.36,r*.24,'#ffffe6');
  }

  function flywheel(c) {
    // Open spokes let the mixer show through. The crank pin sits at
    // (84,56), one quarter frame width to the right of the shaft.
    c.save(); c.translate(56,56);
    for(let i=0;i<4;i++) {
      const spoke='M7 -9 Q21 -5 39 -9 V9 Q21 5 7 9Z';
      path(c,spoke,gradient(c,0,-8,0,16,...lacquer),ink,3);
      path(c,'M15 -4 Q24 -2 34 -4',null,'#ffab7b',2);
      c.rotate(Math.PI/2);
    }
    function ring(r,w,color,start=0,end=Math.PI*2) {
      c.beginPath(); c.arc(0,0,r,start,end);
      c.strokeStyle=color; c.lineWidth=w; c.stroke();
    }
    ring(43,18,ink);
    ring(43,13,gradient(c,-25,-40,54,85,'#ffd86a','#ff990e','#a9340e','#ffa71b','#82320e'));
    ring(44,9,gradient(c,0,-49,0,97,'#fff7ad','#ffc742','#d4590c','#ffab1d','#ffe884'));
    ring(47,2.5,'#ffffcf',3.52,4.35);
    ring(40,2,'#ffec78',.7,1.96);
    spot(c,0,0,17,ink);
    spot(c,0,-1,14.5,gradient(c,0,-15,0,30,...gold));
    path(c,'M0 -10 L28 -7 V8 L0 11 A11 11 0 1 1 0 -10Z',
      gradient(c,0,-10,0,20,...lacquer),'#82220a');
    rivet(c,0,0,8);
    rivet(c,28,0,12);
    spot(c,28,0,6,'#7e3708');
    spot(c,27,-1,4.8,gradient(c,25,-5,4,9,'#fffce1','#ffeb99','#be580b'));
    c.restore();
  }

  function piston(c, [dark,mid,light,shade]=['#035649','#16a47b','#53d6a6','#034031']) {
    // Brass shoe under a domed jade enamel die.
    const shoe='M19 67 H109 V83 C109 93 19 93 19 83Z';
    path(c,shoe,brass(c,19,90),ink,3);
    const band='M6 54 H122 V70 C122 87 6 87 6 70Z';
    path(c,band,brass(c,6,116),ink,3);
    path(c,'M8 69 C11 83 117 83 120 69',null,'#ffe68e',2);
    const head='M6 59 C6 13 122 13 122 59 C122 77 6 77 6 59Z';
    path(c,head,gradient(c,6,0,116,0,dark,mid,light,mid,dark,shade,mid),ink,3);
    path(c,'M10 48 C28 15 102 20 118 47 Q76 32 10 48Z','#fffbe735');
    path(c,'M15 46 Q19 40 29 37 M12 53 L12 54',null,'#fffde8',3.5);
    path(c,'M8 58 C8 74 120 74 120 58',null,'#ffe8ac',2);
    round(c,45,4,38,28,5,ink);
    round(c,48,6,32,25,3,gradient(c,48,0,32,0,'#983b18','#ffdda1','#d36e33','#7b3012','#e8894e'));
    const collar='M36 25 C36 19 92 19 92 25 V36 C92 46 36 46 36 36Z';
    path(c,collar,brass(c,36,56),ink,3);
    path(c,'M39 26 Q64 31 89 26',null,'#fff2a1',2);
    for(const x of [31,64,97]) rivet(c,x,x===64?55:52,6);
  }

  function jaw(c) {
    // Teeth face down. The opposing bar rotates half a turn.
    let teeth='M12 34 H116 V49';
    for(let x=116;x>12;x-=13) teeth+=' l-6.5 9 -6.5 -9';
    path(c,teeth+'Z',gradient(c,0,40,0,18,'#94320b','#fdb634','#fff7b1'),ink,3);
    round(c,4,4,120,40,10,ink);
    round(c,7,7,114,34,7,brass(c,7,114));
    round(c,9,8,110,3,1.5,'#ffef9c');
    round(c,24,8,80,31,6,'#823b11');
    round(c,26,10,76,26,5,gradient(c,0,10,0,26,...lacquer));
    round(c,32,13,63,3,1.5,'#ffd9a5');
    round(c,31,32,65,2,1,'#ff7265');
    rivet(c,16,24,7); rivet(c,112,24,7);
  }

  function bundle(c) {
    const box='M6 29 L48 6 L106 26 V81 L63 106 L6 85Z';
    path(c,box,gradient(c,8,30,27,70,'#ffe39c','#e99840','#c16423'));
    path(c,'M63 50 L106 26 V81 L63 106Z',gradient(c,63,62,44,15,'#964719','#b35c22','#d47d2b'));
    path(c,'M6 29 L48 6 L106 26 L63 50Z',gradient(c,18,12,39,42,'#ffbb55','#ffecaf','#ffbe58'));
    path(c,'M28 17 L84 38',null,'#b26827',2);
    path(c,'M8 30 L63 51 L104 27 M63 51 V103',null,'#ffe49a',2.5);
    path(c,'M25 36 L67 13 L85 19 L43 43 V98 L25 92Z',
      gradient(c,25,22,0,72,'#fb5b3e','#c51710','#ff6450','#e42213','#991214'),'#85200d',2);
    path(c,'M26 36 L42 42 M29 36 L67 15',null,'#ffcc7a',2.5);
    path(c,box,null,ink,3.5);
    // A pressed brass seal on the packing band.
    rivet(c,34,65,13);
    spot(c,34,65,8,'#045347');
    path(c,'M30 69 Q27 60 39 60 Q39 71 30 69Z','#baf68c');
  }

  function beacon(c) {
    round(c,4,65,88,27,11,ink);
    round(c,7,67,82,22,8,gradient(c,7,0,82,0,'#12231c','#45746a','#162f2a','#051a18','#467569'));
    const dome='M15 67 V39 C15 -5 81 -5 81 39 V67Z';
    path(c,dome,radial(c,48,51,47,'#fffab4','#ffaa09','#ff4602','#df0b06','#810410'),ink,3);
    path(c,'M21 36 C19 13 47 4 62 17 Q30 18 21 36Z','#ffbe81');
    path(c,'M24 31 Q26 22 38 17 M22 40 V42',null,'#fffdd2',5);
    path(c,'M74 36 V50',null,'#ff5d26',4);
    round(c,38,30,20,34,10,radial(c,46,45,22,'#fffffe','#fff88e','#ff9700'));
    const base='M8 66 C8 56 88 56 88 66 V76 C88 87 8 87 8 76Z';
    path(c,base,brass(c,8,80),ink,3);
    path(c,'M11 66 Q48 74 85 66',null,'#fff497',3);
  }

  function kernel(c) {
    const outline='M9 46 C0 31 14 12 30 17 C33 4 48 3 56 12 Q70 8 76 28 C95 31 94 54 83 62 C84 81 67 89 55 82 C46 97 23 91 20 75 C8 72 3 60 9 46Z';
    path(c,outline,radial(c,39,31,63,'#fffcda','#ffe7b0','#e88a22'),'#b45319',2.5);
    for(const [x,y,r] of [[63,63,19],[38,70,18],[73,45,16],[26,36,19],[19,55,12],[49,26,19]]) {
      spot(c,x,y,r,radial(c,x-4,y-6,r*1.47,'#fffffb','#fff9df','#ffebb4','#ffb84200'));
    }
    path(c,'M31 50 Q34 39 43 45 Q43 33 54 34 Q64 37 52 49 Q61 58 49 59 Q42 52 31 50Z',
      radial(c,45,46,15,'#af4606','#ee7800','#ffca39'));
    path(c,'M14 37 Q15 25 27 24 M38 18 Q43 12 49 15 M28 66 Q34 59 42 61',null,'#fff',4);
  }

  function spark(c) {
    spot(c,32,32,28,radial(c,32,32,28,'#fffba4','#ffd55080','#ffbe1500'));
    path(c,'M32 4 Q34 28 38 29 L59 32 L38 35 Q34 36 32 60 Q30 36 26 35 L5 32 L26 29 Q30 28 32 4Z',
      radial(c,32,32,28,'#fff','#fffecc','#fff1aa7d'));
    spot(c,32,32,7,radial(c,32,32,7,'#fff','#fff','#fffff300'));
  }

  function puff(c) {
    // Overlapping translucent lobes give the quick exhaust a soft edge,
    // distinct from both the buttery popcorn and the steam's round halo.
    for(const [x,y,r] of [[34,59,30],[76,58,16],[24,45,20],[50,36,32],[60,53,26]]) {
      const g=radial(c,x,y,r,'#fffef8','#fffbee','#ffeecfda','#dbc69400');
      spot(c,x,y,r,g);
      spot(c,x-r*.18,y-r*.23,r*.69,radial(c,x-r*.18,y-r*.23,r*.69,'#fff','#fffefc91','#fffef600'));
    }
  }

  const dies = {};
  [
    ['#093879','#4596e0','#eafaff','#0e3568'], ['#9c2707','#eb630b','#ffba46','#722008'],
    ['#9f0d35','#f02b67','#ffabc1','#860432'], ['#43520b','#81ad21','#d2eb78','#34330d'],
    ['#b3400a','#f59f10','#fff09a','#873403'], ['#621220','#ac4344','#e99a78','#370d19']
  ].forEach((colors,i) => { dies['die'+i]=[112,84,c=>{ c.scale(.875,.875); piston(c,colors); }]; });
  return {
    ...dies, stud:[40,40,c=>rivet(c,20,20,16)],
    flywheel:[112,112,flywheel], kernel:[96,96,kernel], piston:[128,96,piston],
    jaw:[128,64,jaw], bundle:[112,112,bundle], spark:[64,64,spark],
    beacon:[96,96,beacon], puff:[96,96,puff]
  };
};

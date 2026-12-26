'use strict';

// Both backdrop resolutions are windows onto the same garden. All placement,
// including the stone joints and the tree shadows, uses world coordinates.
module.exports = ({draw, shadow, round, spot, gradient}) => {
  const tau = Math.PI * 2;
  const orchardLane = x => -588 - 103 * Math.sin(x / 314 + 1) - x * .044;
  // Footprints are inset by the transparent padding in the source cutouts.
  const lift = {rocks:.24, border:.21, pallet:.32, courier:.39, bush:.36, hedge:.34, flower:.39, grass:.4};
  function drive(y) {
    const d = Math.max(0, y - 1450);
    return d < 460 ? 85 * (Math.cos(d * Math.PI / 460) - 1) :
      20 - 190 * Math.cos((d-460) * Math.PI / 770);
  }

  function wash(c, x, y, rx, ry, color) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, color);
    light.addColorStop(1, color.slice(0, 7) + '00');
    spot(c, 0, 0, 1, light);
    c.restore();
  }

  // Project stone courses perpendicular to the curve, so the driveway keeps
  // its width at the bends. The first straight course fits all four stairs.
  function paving(c, rand, main) {
    const fn = main ? drive : orchardLane;
    const start = main ? 1040 : -2600, end = main ? 4230 : 2600;
    const width = main ? 125 : 66;
    function point(t, offset) {
      const slope = (fn(t + 1) - fn(t - 1)) / 2;
      const normal = offset / Math.hypot(1, slope);
      const u = fn(t) + normal, v = t - normal * slope;
      return main ? [u, v] : [v, u];
    }
    for (const [extra, color] of [[15,'#547e452e'], [9,'#5575335e'], [3,'#99774d'], [0,'#c09263']]) {
      c.beginPath();
      for (let t = start; t <= end; t += 10) c.lineTo(...point(t, -width - extra));
      for (let t = end; t >= start; t -= 10) c.lineTo(...point(t, width + extra));
      c.closePath();
      c.fillStyle = color;
      c.fill();
    }
    const palette = main ? ['#f6dab0','#f0c589','#f5d5a3','#f9dfb4'] : ['#dbae7a','#eecf96','#ebc793'];
    function course(a, b, t, length, curb) {
      const tint = palette[Math.floor(rand() * palette.length)];
      c.beginPath();
      c.moveTo(...point(t + 1, a + 6));
      c.lineTo(...point(t + 1, b - 6));
      c.quadraticCurveTo(...point(t + 1, b - 1), ...point(t + 6, b - 1));
      c.lineTo(...point(t + length - 6, b - 1));
      c.quadraticCurveTo(...point(t + length - 1, b - 1), ...point(t + length - 1, b - 6));
      c.lineTo(...point(t + length - 1, a + 6));
      c.quadraticCurveTo(...point(t + length - 1, a + 1), ...point(t + length - 6, a + 1));
      c.lineTo(...point(t + 6, a + 1));
      c.quadraticCurveTo(...point(t + 1, a + 1), ...point(t + 1, a + 6));
      c.closePath();
      c.fillStyle = curb ? '#ffe5ab' : tint;
      c.fill();
      c.strokeStyle = '#ffefbcaa';
      c.lineWidth = 1.2;
      c.stroke();
    }
    const inset = main ? 20 : 13, edge = width - inset;
    for (let t = start; t < end; t += 49) {
      const joints = main ? [-edge, -43 + rand()*18, 20 + rand()*25, edge] : [-edge, rand()*34-17, edge];
      for (let j = 1; j < joints.length; j++) course(joints[j-1], joints[j], t, 49, false);
    }
    for (let t = start; t < end; t += 37) {
      course(-width, -edge, t, 37, true);
      course(edge, width, t, 37, true);
    }
  }

  function pickets(c, x, y, span, angle) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    const count = Math.round(span / 24);
    for (const h of [-34, -16]) {
      round(c, -span/2, h, span, 10, 2, '#93603b');
      round(c, -span/2, h, span, 7, 2, '#eed09b');
    }
    for (let j=0; j<=count; ++j) {
      const u = span*(j/count - .5);
      const h = j===0 || j===count ? 58 : 47 + 3*Math.cos(j * 1.3);
      round(c, u-8, -h, 16, h, 5, '#996d48');
      round(c, u-7, -h+1, 13, h-4, 4, gradient(c,u,-h,0,h,'#ffffe5','#fff1c6','#dcb177'));
      spot(c, u, -29, 2, '#ae8057');
    }
    c.restore();
  }

  return function landscape(c) {
    let seed = 60463;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const m = c.getTransform();
    const l = -m.e / m.a, t = -m.f / m.d, w = c.canvas.width / m.a, h = c.canvas.height / m.d;
    const visible = (x,y,r) => x>l-r && y>t-r && x<l+w+r && y<t+h+r;
    c.save();
    c.fillStyle = gradient(c,0,-1900,0,5000,'#6fa98d','#a5cd82','#bada85','#a5ce7a','#77b491');
    c.fillRect(l-2,t-2,w+4,h+4);
    for (let i=0; i<1650; ++i) {
      const x = rand()*5400-2700, y = rand()*7100-2750, r = 55 + 240*rand();
      if (visible(x,y,r)) wash(c,x,y,r,r*.69,i%3 ? '#fff48c38' : '#3083554d');
    }
    // Sparse wildflower patches leave larger pools of quiet grass between groups.
    for (let i=0; i<3100; ++i) {
      const x = rand()*5000-2500, y = rand()*6700-2550;
      for (let j=0; j<4; ++j) {
        const u=x+rand()*82-41, v=y+rand()*53-26;
        if (!visible(u,v,16)) continue;
        if (i%5 === 0 && j<2) {
          for (let a=0; a<5; ++a)
            spot(c,u+4*Math.cos(a*tau/5),v+3*Math.sin(a*tau/5),3,'#fffde7dd');
          spot(c,u,v,2.9,'#f8ac37');
        } else {
          c.beginPath();
          for (const [dx,dy] of [[-9,-5],[-2,-1],[1,-9],[3,-1],[9,-4],[3,4],[-3,4]]) c.lineTo(u+dx,v+dy);
          c.fillStyle = j%2 ? '#48893754' : '#f4ffb975';
          c.fill();
        }
      }
    }
    // A sandstone pull-off behind the truck keeps the lane itself clear.
    round(c,3,1505,390,144,26,'#55753373');
    round(c,0,1498,388,143,22,'#bc905f');
    for (let row=0; row<3; row++) for (let col=0; col<5; col++) {
      round(c,1+77*col,1499+row*47,75,45,col===4 && row!==1 ? 16 : 6,'#ebc996');
    }
    paving(c, rand, false);
    paving(c, rand, true);
    for (const x of [-910,-667,-600,69,333,378,813,1198]) {
      wash(c,x,orchardLane(x)-62,169,88,'#67803747');
    }

    const garden = [];
    function put(name, x, y, size, tilt = 0) {
      if (visible(x,y,size*1.3)) garden.push({name,x,y,size,tilt});
    }
    function trees(x, y, size, sign, fruit) {
      const variant = Math.abs(Math.round(x+2*y)) % 4;
      put(variant===2 ? 'tree' : 'shadeTree',x,y,size);
      if (variant!==1) put(fruit ? 'apple' : 'tree',x+sign*size*.53,y+size*.21,size*.64);
      put(['bush','hedge','grass','rocks'][variant],x-sign*size*.29,y+size*.15,size*.4);
      put(variant===1 ? 'bush' : 'grass',x+sign*size*.22,y+size*.19,size*.25);
    }
    // The rear footpath and side orchards extend beyond the limits of panning.
    for (let i=0; i<236; ++i) {
      const x = rand()*5200-2600, y = rand()*7100-2700, size=170+rand()*155;
      if (Math.abs(x)<1430 && y>-1220 && y<2260) continue;
      if (y>1200 && Math.abs(x-drive(y)) < 505) continue;
      const gap = y-orchardLane(x);
      if (gap>-160 && gap<size+138) continue;
      trees(x,y,size,i%2 ? 1 : -1,i%4===0);
    }
    for (const [x,y,s,d] of [
      [-1250,-794,302,1],[-860,-1050,247,-1],[-593,-691,249,1],[-204,-944,270,-1],
      [296,-899,303,1],[713,-1091,290,1],[943,-771,244,-1],[1340,-1067,282,-1],
      [-1162,-244,280,1],[-727,-218,224,1],[-159,-231,229,-1],[405,-218,259,1],[934,-195,270,-1]
    ]) trees(x,y,s,d,x<0);
    for (const [x,y,s] of [[-945,-686,148],[50,-820,203],[660,-790,185],[-452,-210,147],[117,-287,206],[1094,-318,178]]) {
      put('apple',x,y,s);
      put('hedge',x+s*.36,y+22,s*.63);
    }
    for (const [x,y,w,a] of [[-728,-592,245,-.11],[-172,-189,222,.03],[344,-764,241,.09],[778,-263,188,-.1]]) {
      put('pickets',x,y,w,a);
      put('rocks',x-w*.47,y+15,105);
      put('bush',x+w*.46,y+13,86);
    }
    for (let x=-2050; x<2260; x+=170+rand()*340) {
      const side = rand()<.5 ? 1 : -1;
      put('grass',x,orchardLane(x)+side*91,58);
      put('flower',x+43,orchardLane(x+43)+side*102,42);
    }
    // Behind the first wing and the narrow rectangular halls, expansion hides
    // whole rows of plants without leaving half-trees beside the walls.
    for (const side of [-1,1]) {
      for (let i=0; i<5; ++i) {
        const y = 123 + i*242 + side*55;
        trees(side*(1150+rand()*100),y,211+rand()*63,side,i%2===1);
      }
      for (const [i,y] of [65,501,716,973].entries()) {
        put(i%2 ? 'tree' : 'apple',side*849,y+side*14,154+rand()*35);
        put(i%2 ? 'grass' : 'hedge',side*801,y+side*12+15,80);
      }
      put('pickets',side*838,425,145,side*.04);
      put('bush',side*900,448,92);
      put('rocks',side*805,795,116);
    }
    for (const y of [178,593,925]) {
      trees(509,y,216,-1,y<900);
      put('hedge',583,y+33,141);
    }

    // A low bed along the first workshop apron is fully covered by the next.
    put('pickets',-532,1144,232,.015);
    put('rocks',-638,1141,92);
    put('border',-442,1146,104);
    put('flower',-375,1144,62);
    put('hedge',-235,1141,94);
    put('grass',-172,1143,51);
    for (const side of [-1,1]) {
      put('pickets',side*341,1291,288,-.035*side);
      put('bush',side*458,1311,115);
      put('hedge',side*305,1317,134);
      put('flowers',side*192,1330,89);
      put('rocks',side*555,1275,124);
      trees(side*788,1439,224,side,side<0);
      trees(side*1116,1638,267,side,true);
      put('pickets',side*786,1556,230,side*.06);
      put('bush',side*913,1575,116);
    }
    // A small dispatch bay beside the shared drive, clear of the circular stairs.
    put('courier',200,1616,171);
    put('pallet',328,1595,113);
    put('hedge',413,1622,113);
    put('flowers',-225,1569,102);
    put('rocks',-363,1584,154);
    for (const [x,y,s,d] of [
      [-550,1589,266,-1],[559,1526,201,-1],[813,1868,294,-1],[-814,1864,290,1],
      [-1218,2067,259,1],[-492,2165,245,-1],[349,1948,260,1],[1040,2246,300,-1],
      [-184,2528,237,-1],[574,2638,226,1],[-351,2944,251,-1],[280,3147,302,1]
    ]) trees(x,y,s,d,y<2000);
    for (let y=1690; y<4200; y+=149) {
      const s=rand()<.5 ? -1 : 1;
      put(rand()<.4 ? 'rocks' : 'bush',drive(y)+s*(222+rand()*45),y,84+rand()*41);
      put('grass',drive(y)-s*185,y+42,61);
    }

    // Paint projected shade before all silhouettes, then a tighter contact
    // shadow under each trunk, planter or load, in ground depth order.
    garden.sort((a,b)=>a.y-b.y);
    for (const {x,y,size} of garden)
      wash(c,x+size*.21,y+size*.04,size*.68,size*.21,'#2d6629a5');
    for (const {name,x,y,size,tilt} of garden) {
      if (name==='pickets') {
        pickets(c,x,y,size,tilt);
        continue;
      }
      shadow(c,x,y,size*.74);
      draw(c,name,x,y-size*(lift[name] ?? .43),size,undefined,0,x>0);
    }

    const mist = c.createRadialGradient(0,615,566,0,615,2740);
    mist.addColorStop(0,'#ecf4b929');
    mist.addColorStop(.3,'#d8eab548');
    mist.addColorStop(.68,'#a1d1ae7d');
    mist.addColorStop(1,'#82b8acb8');
    c.fillStyle=mist;
    c.fillRect(l-2,t-2,w+4,h+4);
    // Feather the meadow onto the same artwork at horizon resolution.
    if (m.a > .5) {
      c.globalCompositeOperation='destination-in';
      for (const [x,y,dx,dy] of [[l,t,120,0],[l+w,t,-120,0],[l,t,0,130],[l,t+h,0,-130]]) {
        c.fillStyle=gradient(c,x,y,dx,dy,'#00000000','#000000');
        c.fillRect(l-2,t-2,w+4,h+4);
      }
    }
    c.restore();
  };
};

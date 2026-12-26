// Nine-slice panels and effects used by the workshop.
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
  // A walnut case, brass inner lip and warm porcelain inlay. Only the
  // straight grain is stretched by the nine-slice renderer.
  panel('console', 35, [
    [0,'#48210e'],[3,'#ffcc65','#ae581c','#743311'],[5,'#7c340f'],
    [7,'#fab75b','#ab5723','#904019','#cb7635'], [12,'#ad5520','#dc893b','#8e411b'],
    [15,'#6b3018'],[17,'#fff09e','#f5b636','#ffde7d'],[19,'#ba6825'],
    [21,'#ffe5a5'],[24,'#fffae4','#fff3d2','#ffebba']
  ]);
  panel('socket', 19, [
    [0,'#fff9df'],[1,'#b7692c','#eeb565'],[3,'#d69352','#ffe3a4'],
    [6,'#f1be74','#ffebbc','#fff0ca']
  ]);
  panel('selected', 16, [
    [0,'#11614e'],[2,'#ffa626','#ffc84d'],[4,'#fff9b4'],[6,'#efffc9','#caf1ae']
  ]);
  panel('cubby', 19, [
    [0,'#fffce3'],[2,'#a95621'],[4,'#ffdc76','#eba63d'],[6,'#5a2411'],
    [9,'#70301b','#914521','#ae5b25']
  ]);
  // Teal fills, cream returns and gold purchases never share an enabled skin.
  for (const [name, edge, side, sheen, light, dark] of [
    ['load','#174435','#075a50','#c3ffd2','#1fc079','#068166'],
    ['return','#94511d','#cd8438','#fffce8','#fff8d9','#ffd48a'],
    ['invest','#864009','#c1630e','#fff8a2','#ffde47','#ff9d17'],
    ['unavailable','#9d7854','#b39878','#f5ebcd','#eee1c8','#d6c09e']
  ]) panel(name,19,[
    [0,edge],[2,side],[4,sheen,light,side],[6,light,dark],[8,light,dark]
  ]);
  // Inset dial behind the actual current model in the header.
  add('port',bitmap(192,192,c=>{
    spot(c,96,99,93,'#50240c8f');
    spot(c,96,94,94,'#6a2f13');
    spot(c,96,94,90,gradient(c,4,176,'#fff3a7','#f4ae29','#a74a0c','#ffd367'));
    spot(c,96,94,81,'#87391b');
    spot(c,96,94,77,gradient(c,17,154,'#f3bb67','#fff0b8','#fffce9'));
    for (let i=0;i<18;i++) {
      const angle=i*Math.PI/9;
      c.beginPath();c.moveTo(96,94);c.arc(96,94,76,angle,angle+.12);
      c.fillStyle='#fffce260';c.fill();
    }
    for(let i=0;i<4;i++){
      const a=(i+.5)*Math.PI/2, x=96+85*Math.cos(a), y=94+85*Math.sin(a);
      spot(c,x,y,4,'#823b0c');spot(c,x,y-1,3,'#ffd654');spot(c,x-1,y-2,1.6,'#ffffdf');
    }
  }));
  panel('gold', 16, [[0, '#743307'], [2, '#fffbcf', '#ffdd49', '#e57b04'], [4, '#fff18a', '#ffb625']]);
  panel('green', 17, [[0, '#553213'], [2, '#d9ff8c', '#8dda32', '#178027'], [4, '#a2eb4d', '#60c733', '#3cb03b', '#24902c']]);
  panel('maxed', 17, [[0, '#53452a'], [2, '#ffffc1', '#90ae66'], [4, '#a6c884', '#548752']]);
  panel('toast',13,[[0,'#683007'],[2,'#ffe280'],[4,'#553016','#382311']]);
  add('vignette', bitmap(512, 512, c => {
    const g = c.createRadialGradient(256, 256, 200, 256, 256, 367);
    g.addColorStop(0, '#142f2400'); g.addColorStop(.6, '#183b261b'); g.addColorStop(1, '#112d2260');
    c.fillStyle = g; c.fillRect(0, 0, 512, 512);
  }));
};

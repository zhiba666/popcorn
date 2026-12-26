// Board controls and enamel signs. Food sprites come from their own sheets.
module.exports = function factoryIcons({bitmap, add, gradient, spot, round}) {
  // Enamel faces share a raised copper lip. Keep the bright centre of the
  // medallion clear for the live product or the ingredient in short supply.
  const brass=(c,h)=>gradient(c,0,4,0,h-8,'#fff4b0','#ffca56','#cb671e','#ffbf49','#9c3c0f');
  // Inlaid depot signs carry the same enamel as their roofs.
  for (const [key,light,shade] of [
    ['granarySign','#16817a','#064443'], ['shippingSign','#b74523','#722116']
  ]) add(key,bitmap(312,96,c=>{
    round(c,3,5,306,91,25,'#46200e77');
    round(c,0,0,312,92,26,'#662a0e');
    round(c,4,4,304,83,22,brass(c,87));
    round(c,10,9,292,71,17,'#733111');
    round(c,12,11,288,66,15,gradient(c,0,9,0,68,light,shade));
    round(c,27,13,258,3,2,'#ffefb656');
    for(const x of [24,288]) {
      spot(c,x,46,8,'#4b2714');
      spot(c,x,45,6,gradient(c,x,39,0,12,'#ffffc8','#ffbf37','#cc701f'));
    }
  }));
  const plates={
    badgeCorn:['#522011','#85401a','#5f2714','#411811'],
    badgeRice:['#063a3d','#127973','#08544b','#052e32'],
    badgeMissing:['#ae3b08','#de6005','#be4302','#962504'],
    badgeBlocked:['#941412','#e42d1a','#c5140e','#750611'],
    badgeIdle:['#e8ad68','#fff5d0','#ffe6b4','#eeb771']
  };
  for(const [key,colors] of Object.entries(plates))add(key,bitmap(256,112,c=>{
    const idle=key==='badgeIdle', warning=key==='badgeBlocked'||key==='badgeMissing';
    const metal=gradient(c,0,4,0,96,'#fff6ba','#ffbc48','#c66217','#ff9b23','#ffd565','#a94513');
    // Clipped corners on alerts, a soft pill for standby, a meter on running units.
    function shell(inset,y,fill) {
      const x1=(idle?0:54)+inset, x2=256-inset;
      const y1=y+inset, y2=y+98-inset;
      if(!warning)return round(c,x1,y1,x2-x1,y2-y1,(idle?49:28)-inset,fill);
      const cut=23-inset*.55;
      c.beginPath();c.moveTo(x1,y1);c.lineTo(x2-cut,y1);c.lineTo(x2,y1+cut);
      c.lineTo(x2,y2-cut);c.lineTo(x2-cut,y2);c.lineTo(x1,y2);c.closePath();
      c.fillStyle=fill;c.fill();
    }
    shell(1,14,'#4f210d64');
    shell(0,10,'#542007');
    shell(0,4,'#682907');
    shell(4,4,metal);
    shell(10,4,'#864115');
    shell(13,4,gradient(c,0,16,0,75,...colors));
    c.save();c.clip();
    c.beginPath();c.moveTo(0,66);c.quadraticCurveTo(100,32,256,42);
    c.lineTo(256,0);c.lineTo(0,0);c.closePath();
    c.fillStyle=gradient(c,0,18,0,31,'#fff9dc60','#fff7c90b');c.fill();
    c.restore();
    round(c,idle?58:118,8,75,3,2,'#ffffe2d9');
    if(idle){
      spot(c,228,54,8,'#fff1bd');spot(c,228,52,8,'#875025');spot(c,228,52,5,metal);
      return;
    }
    if(!warning) {
      // The runtime fills the inset from x=112 to 232 at y=78..88.
      round(c,108,74,128,19,9,'#ffd37094');
      round(c,108,73,128,18,9,'#241610');
    }
    if(key==='badgeBlocked'){
      c.beginPath();c.moveTo(55,10);c.lineTo(99,98);c.lineTo(10,98);c.closePath();
      c.lineJoin='round';c.lineWidth=20;c.strokeStyle='#632509';c.stroke();
      c.lineWidth=12;c.strokeStyle=metal;c.stroke();
      c.fillStyle=gradient(c,0,36,0,62,'#fffedf','#ffe277');c.fill();
      round(c,46,36,17,31,8,'#a91109');spot(c,54,78,8,'#a91109');
      return;
    }
    spot(c,55,58,54,'#52210972');spot(c,54,54,54,'#642610');
    spot(c,54,53,49,metal);spot(c,54,53,42,'#9b4c16');
    spot(c,54,54,39,gradient(c,35,16,25,71,'#eab664','#fff8d4','#fffdf2','#ffd788'));
    c.beginPath();c.arc(54,53,46,3.72,4.44);
    c.lineCap='round';c.lineWidth=4;c.strokeStyle='#fffdd7';c.stroke();
  }));
  add('hopper',bitmap(100,100,c=>{
    const copper=gradient(c,12,0,74,0,'#a34a18','#ef942e','#fff4a0','#d7721d','#8b3d12');
    round(c,31,56,38,39,8,'#613018');
    round(c,38,64,24,24,4,gradient(c,38,0,24,0,'#267978','#80c5a3','#1e6155'));
    c.beginPath();c.moveTo(8,24);c.lineTo(92,24);c.lineTo(65,70);c.lineTo(35,70);c.closePath();
    c.lineWidth=9;c.lineJoin='round';c.strokeStyle='#6a3217';c.stroke();
    c.fillStyle=copper;c.fill();
    c.beginPath();c.ellipse(50,24,42,15,0,0,Math.PI*2);c.stroke();
    c.fillStyle=gradient(c,0,8,0,30,'#ffea88','#ffbd51','#fff5b2');c.fill();
    c.beginPath();c.ellipse(50,24,35,10,0,0,Math.PI*2);
    c.fillStyle=gradient(c,0,14,0,18,'#3d1c13','#955024');c.fill();
    round(c,26,63,48,15,6,'#6a3217');round(c,31,66,38,7,3,copper);
  }));
  add('idleParcel',bitmap(88,88,c=>{
    c.lineJoin='round';
    function outline() {
      c.beginPath();c.moveTo(7,20);c.lineTo(44,7);c.lineTo(81,20);
      c.lineTo(81,65);c.lineTo(44,81);c.lineTo(7,65);c.closePath();
    }
    outline();
    c.fillStyle=gradient(c,0,20,0,60,'#f8db9c','#c08b55');c.fill();
    c.beginPath();c.moveTo(44,34);c.lineTo(81,20);c.lineTo(81,65);c.lineTo(44,81);
    c.fillStyle='#b58658';c.fill();
    c.beginPath();c.moveTo(7,20);c.lineTo(44,7);c.lineTo(81,20);c.lineTo(44,34);
    c.fillStyle='#fff0bd';c.fill();
    c.beginPath();c.moveTo(61,12);c.lineTo(25,27);c.lineTo(25,50);
    c.lineWidth=14;c.strokeStyle='#638179';c.stroke();
    c.beginPath();c.moveTo(7,20);c.lineTo(44,34);c.lineTo(81,20);
    c.moveTo(44,34);c.lineTo(44,81);
    c.lineWidth=4;c.strokeStyle='#785235';c.stroke();
    outline();c.lineWidth=7;c.stroke();
  }));
  // At overview scale the full bezel and highlights become subpixel.
  add('settingsSmall',bitmap(96,96,c=>{
    spot(c,48,48,48,'#592915');
    spot(c,48,47,44,brass(c,90));
    spot(c,48,47,38,'#064948');
    c.translate(48,47);
    c.beginPath();
    for(let i=0;i<8;i++) {
      const t=i*Math.PI/4;
      for(const [a,r] of [[-.23,24],[-.17,32],[.17,32],[.23,24]]) {
        c.lineTo(Math.cos(t+a)*r,Math.sin(t+a)*r);
      }
    }
    c.closePath();
    c.fillStyle='#fff7d8';c.fill();
    spot(c,0,0,12,'#064948');
  }));
};

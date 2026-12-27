// Shared by the scene and the pointer hit tests.
export const maxLevel = 6;
export type Point = [number, number];

export const building = (id: number, level: number) => 'machine' + id + '-' + level;
export const ricePress = (flavour: number, tier: number) => 'press' + flavour + '-' + tier;
export const riceCake = (flavour: number, grade: number) => 'rice' + flavour + '-' + grade;

// Coordinates are shared by the transport scheduler and hit testing.
// Stage is zero-based. The initial building ends just beyond the common aisle.
export const floorAspect = 1 / Math.sqrt(3);
export const ringRadius = 1140;
export const ringCenter = 708;
export const bounds = [
  [-730, 0, 270, 1050], [-730, 0, 830, 1120],
  [-965, 0, 1065, 1150], [-ringRadius, ringCenter-ringRadius*floorAspect, ringRadius, ringCenter+ringRadius*floorAspect]
];
export const capacityByStage = [2, 6, 10, 12];
export const sides = [[2, 0], [4, 2], [5, 5], [6, 6]];
// Saved paths use a vertical unit of 1/.65 floor units. Restore square
// units, rotate the plan 45 degrees, then look down at atan(1/sqrt(2)).
// Project only at the drawing boundary so the simulation keeps its distances.
export const sunRay = {x:.56,y:.80};
export const beltHeight = 55;
// Orthographic views have no perspective falloff.
export const depthScale = (_y: number) => 1;
export function projectFloor(x:number, y:number, center=540):Point {
  const depth=(y-center)/.65;
  return [(x-depth)*Math.SQRT1_2,center+(x+depth)/Math.sqrt(6)];
}
export function projectSite(stage:number, x:number, y:number):Point {
  return projectFloor(x,y,stage===3 ? ringCenter : 540);
}
export const ringPoint = (a: number):Point =>
  [ringRadius*Math.cos(a),ringCenter+ringRadius*floorAspect*Math.sin(a)];
export function floorOutline(stage: number, segments=48): Point[] {
  if(stage===3)return Array.from({length:segments},(_,i)=>ringPoint(2*Math.PI*i/segments));
  const [l,t,r,b]=bounds[stage];
  return [projectFloor(l,t),projectFloor(r,t),projectFloor(r,b),projectFloor(l,b)];
}
export const sign = (series: number) => series ? 1 : -1;
export const seriesOf = (id: number) => id < 2 || id >= 14 ? id % 2 : id >= 8 ? 1 : 0;
export const flavour = (id: number) => (id - 2) % 6;
export const storeModel = (id: number) => id === 18 ? 'granary' : 'shipping';

// Tabletop, feet, controls and discharge ports share this local frame. Rotate
// in plan before foreshortening, so vertical posts always stay vertical.
const benchTurns = [0, .20, .43, .62, Math.PI/4];
// In the rotunda the two banks of benches face the inner service aisle.
const ringTurns=[4,-4,-4,4,4,4,4,4,-4,-4,-4,-4,-4,4,4,-4];
export function benchTurn(stage: number, id: number) {
  if (stage!==3) return id===4 || id===5 || id===10 || id===11 ? 4 : -4;
  return ringTurns[id] ?? -4;
}
function makeBenchFrame(turn: number) {
  const yaw=benchTurns[Math.abs(turn)]*Math.sign(turn);
  const cos=Math.cos(yaw), sin=Math.sin(yaw);
  // (0,0,0) is the floor under the bench, 70 units below the deck.
  const point=(u:number,v:number,h:number):Point=>[
    u*cos+v*sin, 94+(v*cos-u*sin)*floorAspect-h
  ];
  return {cos,sin,point,slope:-floorAspect*sin/cos};
}
const frames=Array.from({length:9},(_,index)=>makeBenchFrame(index-4));
export const benchFrame=(turn:number)=>frames[turn+4];
export function benchKey(side:number,turn:number,deluxe=false) {
  return (deluxe?'deluxe':'base')+side+(turn ? '_'+turn : '');
}
export const housingFlip = (id:number,turn:number) =>
  id>=2 && id<14 && (seriesOf(id) ? turn<0 : turn>0);

// Shared machines change housing at the same speed as their upgraded plinth.
export const deluxeEquipment = (id: number, speed: number) =>
  (id < 2 || id === 14 || id === 15) && speed >= (id === 0 ? 4 : 6);

// Motor speed determines the machine, never the grade of the food on its tray.
export function outletTier(speed:number) { return Math.min(maxLevel-1,Math.floor(speed/2)); }
export function machineModel(id: number, speed: number) {
  if (id < 2 || id === 14 || id === 15) {
    const name = id === 0 ? 'popper' : id === 1 ? 'steamer' : id === 14 ? 'bucketPack' : 'ricePack';
    return deluxeEquipment(id, speed) ? name + 'Deluxe' : name;
  }
  const tier = 1 + outletTier(speed);
  return seriesOf(id) ? ricePress(flavour(id), tier) : building(flavour(id), tier);
}
const angle = (i: number) => .36 + i * .48;
const columns = [335, 565, 565, 335, 795];
const ringSites = [[860,860,860,845,790,825],[840,790,836,840,842,850]];
function ellipse(s: number, t: number, rx: number, ry: number): Point {
  return [sign(s) * rx * Math.sin(t), ringCenter - ry * Math.cos(t)];
}
export function location(stage: number, id: number): Point {
  const s = seriesOf(id), side = sign(s), ring = stage === 3;
  if (id === 18) return [0, ring ? ringCenter - 850*.65 : 112];
  if (id === 19) return [0, ring ? ringCenter + 830*.65 : 909];
  if (id < 2) {
    // A single row on the 45° grid puts a kettle either side of the tower,
    // with enough clearance for the largest housings and their warning plates.
    if (ring) return [side*384-26,ringCenter-26*.65];
    return [side*110,334];
  }
  // Keep each final roller underneath its sealer on the diagonal exit.
  if (id >= 14) return ring ? [side*128,ringCenter+590*.65] : [side*145,708];
  const i = flavour(id);
  if (!ring) return [side * columns[i], i === 2 || i === 3 ? 781 : 334];
  const radius = ringSites[s][i];
  return ellipse(s, angle(i), radius, radius*.65);
}

// The stair-stepped back gallery carries the high feed bins. These are
// vertical offsets, applied after projection, including for pointer targets.
export function platformHeight(id:number) {
  switch(id) {
    case 2: case 3: case 4: return 112;
    case 5: case 8: case 18: return 64;
    case 6: case 9: return 28;
    default: return 0;
  }
}
export function stationPoint(stage:number, id:number):Point {
  const [x,y]=projectSite(stage,...location(stage,id));
  return [x,stage===3 ? y-platformHeight(id) : y];
}

function route(nodes: Point[]) {
  let length = 0;
  const points = nodes.map(([x,y],i) => {
    if (i) length += Math.hypot(x - nodes[i-1][0], y - nodes[i-1][1]);
    return {x,y,d:length};
  });
  function at(distance: number): Point {
    const d = Math.min(length, Math.max(0, distance));
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].d < d) lo = mid; else hi = mid;
    }
    const a = points[lo], b = points[hi], k = (d - a.d) / (b.d - a.d || 1);
    return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
  }
  return {length,points,at};
}

const straightY = 518;
function makeLine(stage: number, series: number) {
  const side = sign(series), count = sides[stage][series];
  const ports = Array<number>(6).fill(-1);
  let path: ReturnType<typeof route>;
  if (stage === 3) {
    // Fixed angular samples put the six junctions exactly on the rendered arc.
    const nodes = Array.from({length:137}, (_, i) => ellipse(series, .24 + .02*i, 625, 405));
    path = route(nodes);
    for (let i = 0; i < count; i++) ports[i] = path.length - path.points[6 + 24*i].d;
  } else {
    const x = count === 5 ? 840 : 610;
    const nodes: Point[] = [[side*x,straightY]];
    for (let i = 0; i <= 16; i++) {
      const t = Math.PI * i / 32;
      nodes.push([side * (205 - 60 * Math.sin(t)), straightY + 60 - 60 * Math.cos(t)]);
    }
    nodes.push([side*145,647]);
    path = route(nodes);
    for (let i = 0; i < count; i++) ports[i] = path.length - (x - columns[i]);
  }
  return {...path, ports};
}
const lines = bounds.map((_,i) => [makeLine(i,0),makeLine(i,1)]);
export function lineLayout(stage: number, series: number) { return lines[stage][series]; }

// Belt seams, release ramps and cargo all sample this path.
// The packer inlet is behind the housing. Extend just the last straight
// segment under the jaws, retaining the scheduler's distance and all ports.
function projectLane(stage:number, x:number,y:number):Point {
  if (stage===3) {
    const [sx,sy]=projectSite(stage,x,y);
    return [sx,sy-beltRise(sy)];
  }
  return projectSite(stage,x,y+51*Math.max(0,(y-578)/69));
}
export function beltRise(projectedY:number) {
  const t=Math.min(1,Math.max(0,(ringCenter+40-projectedY)/380));
  return 64*t*t*(3-2*t);
}
const projectedLines = lines.map((pair,stage) => pair.map(line => ({
  ...line,
  points: line.points.map(p => {
    const [x,y]=projectLane(stage,p.x,p.y);
    return {x,y,d:p.d};
  }),
  at: (distance: number) => projectLane(stage,...line.at(distance)),
  riseAt: (distance:number) => stage===3 ? beltRise(projectSite(stage,...line.at(distance))[1]) : 0,
})));
export function beltPath(stage: number, series: number) { return projectedLines[stage][series]; }

// Trace both edges of the elevated belt for the receiving shadow mask. Use
// the same cross-sections as the offline rails, including the ring's bends.
export function beltSurface(path:ReturnType<typeof beltPath>) {
  const left:Point[]=[], right:Point[]=[];
  for(const {x,y,d} of path.points){
    const a=path.at(d-4),b=path.at(d+4);
    const angle=Math.atan2((b[1]-a[1])/floorAspect,b[0]-a[0]);
    const dx=-37*Math.sin(angle),dy=37*floorAspect*Math.cos(angle);
    left.push([x-dx,y-dy]);right.push([x+dx,y+dy]);
  }
  return left.concat(right.reverse());
}

// Local tray coordinates of each housing on the left-facing front bench.
// The socket at the belt stays fixed while an upgrade moves the mouth.
const mouths = [
  [[-36,32],[-45,32],[-54,33],[-25,35],[-24,35],[-15,35]],
  [[-36,32],[-19,34],[-39,35],[-15,35],[-16,36],[-15,36]],
];
export const cargoHeight = 9;
function slide(slot:number, tier:number, path:ReturnType<typeof beltPath>) {
  const [x,y]=stationPoint(0,slot+2);
  const a=Math.floor(tier), t=tier-a, from=mouths[slot][a], to=mouths[slot][a+1]??from;
  const value=(i:number)=>from[i]+(to[i]-from[i])*t;
  const sx=x+value(0), mouthY=y+value(1);
  const [bx,by]=path.at(path.length-path.ports[slot]);
  const dx=bx-sx, dy=by-cargoHeight-mouthY;
  const fraction=1-18/Math.hypot(dx,dy);
  const rx=sx+dx*fraction, ry=mouthY+dy*fraction;
  return {
    sx, sy:mouthY+cargoHeight, bx, by, forward:true, lift:false, receiver:[rx,ry] as Point,
    x:(sx+rx)/2, y:(mouthY+ry)/2, angle:Math.atan2(-dx,dy),
    width:54, length:Math.hypot(rx-sx,ry-mouthY),
  };
}

export function cargoPath(stage:number,series:number,butterTier:number,caramelTier:number) {
  const path=beltPath(stage,series);
  const slides=stage!==3 && series===0 ? [slide(0,butterTier,path),slide(1,caramelTier,path)] : undefined;
  return {...path,slides};
}

// Discharge points measured across each housing from the centre of its tray.
// Side and rear junctions use a separate take-off beside the motor: a parcel
// must not cross the front face of a press to reach a belt behind it.
const trayOffset = [
  [-28,-25,-12,-17,-8,-4], [-23,-20,-6,-6,-7,-2], [-14,-21,-7,-6,-7,-4],
  [-24,-18,-8,-6,-8,-5], [-15,-9,-7,-6,-9,-3], [-18,-14,-8,-4,-7,-2],
];

export function feedRamp(stage: number, id: number, speed: number,
    path = cargoPath(stage,seriesOf(id),id===2?outletTier(speed):0,id===3?outletTier(speed):0)) {
  const slot = flavour(id);
  const port = path.ports[slot];
  if (port === undefined || port < 0) return;
  if(path.slides && slot<2)return path.slides[slot];
  const [bx, by] = path.at(path.length - port);
  const [x, y] = stationPoint(stage, id);
  const scale = depthScale(y);
  // Shallow approaches leave sideways so the slide clears the front controls.
  const forward = stage===3 ? by-y>Math.abs(bx-x)*.55 : by>y;
  const side = Math.sign(bx-x);
  const turn=benchTurn(stage,id), frame=benchFrame(turn);
  const offset = seriesOf(id) ? 0 : trayOffset[slot][outletTier(speed)];
  const tray=offset*(housingFlip(id,turn)?-1:1);
  const [tx,ty] = forward ? frame.point(tray,27,70) : frame.point(side*84,-9,70);
  const sx = x + (forward ? tx : side*Math.max(76,Math.abs(tx))) * scale;
  const sy = y + ty * scale;
  const dx = bx - sx, dy = by - sy;
  const length = Math.hypot(dx, dy);
  // Bridge the outer rail without painting over the main carrying surface.
  const rim = 25 * length / Math.hypot(dx, dy / floorAspect);
  const portion = 1 - rim / length;
  return { sx, sy, bx, by, forward, lift: by < y, receiver:undefined, angle: Math.atan2(-dx, dy),
    x: sx + dx * portion / 2, y: sy + dy * portion / 2,
    length: (length - rim) * 1.10, width: 74 * scale };
}

// Comic Race 3D: real Eindhoven streets, extruded from OpenStreetMap and drawn like the family comics.
// Race your bike from the start to real places: dodge or jump obstacles, grab stars and throw tennis balls.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { MapData, decode, pointInPoly } from '../src/MapData.js';
import { drawChunk } from '../src/ChunkRenderer.js';
import { RouteTracker, trimToEntrance } from '../src/RouteTracker.js';
import { CHUNK_M, INK } from '../src/config.js';
import * as T from './textures.js';
import { buildBuildings } from './buildings.js';
import { createUI, fmtTime } from './ui.js';

const RADIUS = 170;          // meters of town built around the start (plus a corridor along the race route)
const INK_HEX = 0x2b2118;
const COMIC_SCALE = 1.25;    // characters a bit bigger than life so they read well
const RIDE_SPEED = 12;
const asset = (p) => new URL(p, import.meta.url).href;
const rand = T.rand;
const autopilot = () => location.hash === '#autopilot'; // the hash can arrive after load
const damp = (rate, dt) => 1 - Math.exp(-rate * dt); // frame-rate independent smoothing

const FAMILY = [
  { id: 'hadar', name: 'Hadar', h: 1.62, line: 'Who took my charger?', pass: 'Out of my way!', bike: '#8fb8de' },
  { id: 'einav', name: 'Einav', h: 1.70, line: 'Dinner at six!', pass: 'Beep beep!', bike: '#f2a0b5' },
  { id: 'eitan', kid: true, name: 'Eitan', h: 1.80, line: 'Look, a stag beetle!', pass: 'Aerodynamics!', bike: '#4f8a52' },
  { id: 'erez', kid: true, name: 'Erez', h: 1.50, line: 'One more game…', pass: 'GG, easy!', bike: '#3b3f45' },
  { id: 'barak', kid: true, name: 'Barak', h: 1.23, line: 'Can we get KFC?', pass: 'Too slow!', bike: '#d93a2b' },
  { id: 'july', name: 'July', h: 0.62, line: 'treat…?', thought: true, dog: true },
];
const ui = createUI(FAMILY, asset);

await Promise.all([document.fonts.load('32px "Chewy"'), document.fonts.load('32px "Bangers"')]);
const [rawMap, routes, LANDMARKS] = await Promise.all([
  fetch(asset('../data/map.json')).then((r) => r.json()),
  fetch(asset('../data/routes.json')).then((r) => r.json()),
  fetch(asset('../assets/landmarks/landmarks.json')).then((r) => r.json()), // comic drawings of each destination
]);
const LANDMARK_W = { nettorama: 50, evoluon: 44, burgerking: 24, kfc: 46, psv: 56, ah: 36 }; // meters wide in the world
const map = new MapData(rawMap);
const ROUTES = routes.routes; // each route has its own start (r.from) in a different neighbourhood
const LIMIT_SPEED = 7.0;       // m/s: the time limit allows this average speed, well under full pedalling
const RACE_MAX = 1350;         // meters; longer trips are ridden in stages, so every stage fits in 3 minutes
// Stages per trip (a little slack, so a trip just over one stage length stays one stage)
const stageCount = (meters) => Math.max(1, Math.ceil((meters - 300) / RACE_MAX));
const LANE = 1.8;              // meters between race lanes (left, middle, right)
const timeLimit = (meters) => Math.min(180, Math.ceil(meters / LIMIT_SPEED / 15) * 15); // never over 3 minutes
// Challenges
const JUMP_T = 0.65, JUMP_H = 1.4;   // seconds in the air, meters high
const BALL_RANGE = 50, BALL_MAX = 5; // a thrown tennis ball bounces this far; most you can carry
const PTS = { star: 10, jump: 25, barrier: 50, bonk: 75, smash: 10, pass: 30 };
const PLACE_BONUS = [300, 150, 50];

// ---------- renderer, scene, light ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
document.getElementById('app').appendChild(renderer.domElement);
T.setAnisotropy(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = T.skyTexture();
scene.fog = new THREE.Fog(0xdcecf3, 140, 380);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 1800);
scene.add(new THREE.HemisphereLight(0xffffff, 0xc9b99a, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-150, 220, 90);
scene.add(sun);

// Three hard tones = comic shading instead of smooth realistic light
const toonRamp = new THREE.DataTexture(new Uint8Array([125, 125, 125, 255, 195, 195, 195, 255, 255, 255, 255, 255]), 3, 1);
toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter;
toonRamp.needsUpdate = true;
const toon = (opts) => new THREE.MeshToonMaterial({ gradientMap: toonRamp, ...opts });

// Materials shared by every world build (never disposed)
const inkMat = Object.assign(new LineMaterial({ color: INK_HEX, linewidth: 3.2, fog: true }), { shared: true });
inkMat.resolution.set(innerWidth, innerHeight);
const inkHull = Object.assign(new THREE.MeshBasicMaterial({ color: INK_HEX, side: THREE.BackSide }), { shared: true });
const spriteMat = (tex) => new THREE.SpriteMaterial({ map: tex, fog: true });
// Autumn: most trees have turned orange, red or yellow
const treeMats = [T.treeSprite(), T.treeSprite('#d9822b', '#f0a948', '#a8401f'), T.treeSprite('#c9442a', '#e8703f', '#ffd23f'),
  T.treeSprite('#e0b12e', '#f5d35c', '#c9442a'), T.treeSprite('#b8652a', '#e09a4a', '#e0b12e')].map(spriteMat);
const lampMat = spriteMat(T.lampSprite());
const tulipMat = spriteMat(T.tulipSprite());
const bikeMat = {};
const bikeOf = (color) => (bikeMat[color] ||= spriteMat(T.bikeSprite(color)));
const binMats = ['#3d8a3a', '#7a7f85', '#2f6fd6'].map((c) => spriteMat(T.binSprite(c)));
const coneMat = spriteMat(T.coneSprite()), boostMat = spriteMat(T.boostSprite());
const tippedMat = { cone: Object.assign(coneMat.clone(), { rotation: Math.PI / 2, shared: true }), bin: Object.assign(binMats[0].clone(), { rotation: -Math.PI / 2, shared: true }) };
const puddleMat = Object.assign(new THREE.MeshBasicMaterial({ map: T.puddleTexture(), transparent: true, depthWrite: false }), { shared: true });
// Leaf colors of the autumn trees (index = tree drawing; 0 is the green apple tree)
const LEAF_COLORS = [null, '#d9822b', '#c9442a', '#e0b12e', '#b8652a'];
const leafTex = LEAF_COLORS.map((c) => c && T.leafSprite(c));
const carpetMats = leafTex.map((t) => t && Object.assign(new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide }), { shared: true }));
const benchMat = spriteMat(T.benchSprite());
const pumpkinMat = spriteMat(T.pumpkinSprite()), bikeSignMat = spriteMat(T.bikeSignSprite()), mailboxMat = spriteMat(T.mailboxSprite());
const catMats = ['#3a332c', '#e8913a', '#f3ead7', '#8a8f96'].map((c) => spriteMat(T.catSprite(c)));
const pigeonMats = [0, 1, 2].map((k) => spriteMat(T.pigeonSprite(k)));
const leafPileMat = spriteMat(T.leafPileSprite());
// Parked cars: little toon boxes with ink edges (geometry and materials shared by all of them)
const shared = (o) => Object.assign(o, { shared: true });
const carMats = ['#e8453c', '#2f6fd6', '#f3ead7', '#3d8a3a', '#ffd23f', '#7a7f85', '#2b2118'].map((color) => shared(toon({ color })));
const carGlass = shared(toon({ color: '#a9d8ef' })), carTyre = shared(new THREE.MeshBasicMaterial({ color: '#2b2118' }));
const carGeo = Object.fromEntries(Object.entries({
  body: [4, 0.75, 1.75], bodyHull: [4.14, 0.89, 1.89], cab: [2.1, 0.58, 1.55], cabHull: [2.24, 0.72, 1.69], roof: [2.2, 0.08, 1.6],
}).map(([k, v]) => [k, new THREE.BoxGeometry(...v)]));
carGeo.wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14).rotateX(Math.PI / 2);
for (const g of Object.values(carGeo)) g.userData.shared = true;
const bushMats = [['#4f8a3a', '#79b25a'], ['#c9682a', '#e89a4a'], ['#a8401f', '#d9682a'], ['#5f9a3f', '#9cc25f']].map(([a, b]) => spriteMat(T.bushSprite(a, b)));
const woofMat = Object.assign(new THREE.SpriteMaterial({ map: T.bubble('Woof!'), depthTest: false }), { shared: true });
const pondMat = Object.assign(new THREE.MeshBasicMaterial({ map: T.pondTexture(), transparent: true, depthWrite: false }), { shared: true });
const reedMat = spriteMat(T.reedSprite()), duckMat = spriteMat(T.duckSprite()), ducklingMat = spriteMat(T.ducklingSprite());
const quackMat = Object.assign(new THREE.SpriteMaterial({ map: T.bubble('Quack!'), depthTest: false }), { shared: true });
const starMat = spriteMat(T.starSprite()), ballMat = spriteMat(T.ballSprite()), ballsMat = spriteMat(T.ballsSprite()), barrierMat = spriteMat(T.barrierSprite());
const parkedColors = ['#e8453c', '#2f6fd6', '#3d8a3a', '#2b2118', '#f28ab2'];

function place(material, x, y, w, h, flip = false, parent = worldGroup) {
  const s = new THREE.Sprite(material);
  s.scale.set(flip ? -w : w, h, 1);
  s.center.set(0.5, 0);
  s.position.set(x, 0, y);
  parent.add(s);
  return s;
}
const open = (x, y) => { const k = map.surfaceAt(x, y).kind; return k === 'ground' || k === 'green' || k === 'pitch'; };

// ---------- the world: built around the start plus a corridor along the chosen route ----------
const CELL = 64;
let world = new Set(), worldGroup = null, worldKey = null;
let tallProps = []; // trees and lamps, hidden when they stand between the camera and you
let leafTrees = [];  // autumn trees: where falling leaves come from
let walkers = [];    // neighbours walking their dogs
let pigeons = [], leafPiles = []; // on the race road: pigeons that fly up as you come, heaps of leaves to ride through
let podium = null, podiumSpots = [], podiumCam = null, podiumLook = null; // the prize-giving at the finish
let walkerViews = null; // their drawings (the very first world is built before they load)
const routeDist = (x, y) => route.search(x, y, 0, route.n - 2).dist;
// Buildings the race road runs through (passages under flats, a shopping centre arcade): left out, so you ride through open space
let crossed = new Set();
const solid = (x, y) => { const b = map.buildingAt(x, y); return !!b && !crossed.has(b); };
// The direction you arrive from, over the last 25 m (the very last bit of a route can be a sharp turn into a square)
const finishAngle = () => { const a = route.pointAt(Math.max(0, route.total - 25)), b = route.pointAt(route.total); return Math.atan2(b.y - a.y, b.x - a.x); };
let route = null, startSpot = null, raceStart = null, checkpoints = [], obstacles = [], stars = [], ducks = [];
// A spot on the race road: `off` meters to the right of the route line
// The road's direction averaged over a few meters, so the left and right lanes follow a turn smoothly
// instead of jumping (the inside lane used to jump backwards at a sharp corner)
const laneAngle = (d) => { const a = route.pointAt(Math.max(0, d - 4)), b = route.pointAt(Math.min(route.total, d + 4)); return Math.atan2(b.y - a.y, b.x - a.x); };
const lanePos = (d, off) => { const pt = route.pointAt(d), angle = laneAngle(d), n = angle + Math.PI / 2; return { x: pt.x + Math.cos(n) * off, y: pt.y + Math.sin(n) * off, angle }; };
// Round off sharp corners (up to a 6 m radius, never more than a bit under half of either side)
function roundCorners(p, R = 6) {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length - 2; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1], cx = p[i + 2], cy = p[i + 3];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by), r = Math.min(R, l1 * 0.45, l2 * 0.45);
    if (r < 0.5) { out.push(bx, by); continue; }
    const sx = bx + ((ax - bx) / l1) * r, sy = by + ((ay - by) / l1) * r, ex = bx + ((cx - bx) / l2) * r, ey = by + ((cy - by) / l2) * r;
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push(u * u * sx + 2 * u * t * bx + t * t * ex, u * u * sy + 2 * u * t * by + t * t * ey); }
  }
  out.push(p[p.length - 2], p[p.length - 1]);
  return out;
}
const inWorld = (x, y) => world.has(Math.floor(x / CELL) + ',' + Math.floor(y / CELL));
function mark(x, y, r) {
  for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
    for (let gy = Math.floor((y - r) / CELL); gy <= Math.floor((y + r) / CELL); gy++)
      if (Math.hypot((gx + 0.5) * CELL - x, (gy + 0.5) * CELL - y) <= r + CELL * 0.71) world.add(gx + ',' + gy);
}

function disposeWorld() {
  if (worldGroup) {
    worldGroup.traverse((o) => {
      if (o.geometry && !o.isSprite && !o.geometry.userData.shared) o.geometry.dispose();
      const m = o.material;
      if (m && !m.shared && (!o.isSprite || m.userData.own)) { m.map?.dispose(); m.dispose(); }
    });
    scene.remove(worldGroup);
  }
  for (const t of ground.values()) disposeTile(t);
  ground.clear();
}

function buildWorld(def, stage = 0) {
  disposeWorld();
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  worldKey = def.id + ':' + stage;
  const full = new RouteTracker(roundCorners(trimToEntrance(map, decode(def.path))));
  startSpot = full.pointAt(0);
  const n = stageCount(def.length), len = full.total / n;
  route = n > 1 ? new RouteTracker(full.between(stage * len, (stage + 1) * len)) : full;
  const last = stage === n - 1;
  raceStart = route.pointAt(0);
  world = new Set();
  mark(raceStart.x, raceStart.y, RADIUS);
  for (let d = 0; d <= route.total; d += 25) { const p = route.pointAt(d); mark(p.x, p.y, 150); }

  // The destination itself: a comic drawing of the real building, standing just past the finish line,
  // with a plain block behind it. Map buildings and trees in its spot are left out.
  const lm = last && LANDMARKS[def.id];
  let inLandmark = () => false;
  if (lm) {
    const end = route.pointAt(route.total), a = finishAngle(), fx = Math.cos(a), fy = Math.sin(a);
    const W = LANDMARK_W[def.id], H = (W * lm.h) / lm.w, D = Math.min(25, W * 0.6), gap = 3;
    const cx = end.x + fx * (gap + 0.1 + D / 2), cy = end.y + fy * (gap + 0.1 + D / 2);
    inLandmark = (x, y) => {
      const dx = x - cx, dy = y - cy;
      return Math.abs(dx * fx + dy * fy) < D / 2 + 3 && Math.abs(dy * fx - dx * fy) < W / 2 + 3;
    };
    const tex = new THREE.TextureLoader().load(asset(`../assets/landmarks/${def.id}.webp`));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5 }));
    front.position.set(end.x + fx * gap, H / 2, end.y + fy * gap);
    front.rotation.y = -Math.PI / 2 - a; // facing the arriving rider
    const bh = H * lm.body;
    const back = new THREE.Mesh(new THREE.BoxGeometry(W * 0.97, bh, D), toon({ color: '#8a8f96' }));
    const outline = new THREE.Mesh(new THREE.BoxGeometry(W * 0.97 + 0.3, bh + 0.3, D + 0.3), inkHull);
    for (const m of [back, outline]) { m.position.set(cx, bh / 2, cy); m.rotation.y = front.rotation.y; }
    worldGroup.add(front, back, outline);
  }
  // Little ponds on the grass beside the route, and a duck family on each pond (and on real ponds too)
  const ponds = [];
  const inPond = (x, y) => ponds.some((q) => Math.hypot(x - q.x, y - q.y) < q.r + 1.5);
  const isOpen = (x, y) => open(x, y) && !map.buildingAt(x, y) && !inLandmark(x, y);
  for (let d = 60; d < route.total - 60; d += 90 + rand() * 80) {
    const pt = route.pointAt(d), side = rand() < 0.5 ? 1 : -1, r = 3.5 + rand() * 2.5, off = side * (r + 7 + rand() * 10);
    const x = pt.x + Math.cos(pt.angle + Math.PI / 2) * off, y = pt.y + Math.sin(pt.angle + Math.PI / 2) * off;
    let ok = isOpen(x, y) && !ponds.some((q) => Math.hypot(x - q.x, y - q.y) < 40);
    for (let k = 0; ok && k < 8; k++) ok = isOpen(x + Math.cos(k * 0.785) * (r + 1), y + Math.sin(k * 0.785) * (r + 1));
    if (ok) ponds.push({ x, y, r });
  }
  ducks = [];
  const family = (x, y, r) => {
    const mom = place(duckMat, x, y, 0.95, 0.7), kids = [];
    for (let k = 0, n = 2 + Math.floor(rand() * 3); k < n; k++) kids.push(place(ducklingMat, x, y, 0.45, 0.38));
    const quack = place(quackMat, x, y, 1.8, 0.9);
    quack.renderOrder = 10; quack.visible = false;
    ducks.push({ x, y, r, a: rand() * 6.3, w: (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.2), mom, kids, quack, quackUntil: 0, near: false });
  };
  for (const q of ponds) {
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(q.r * 2, q.r * 2), pondMat);
    pond.rotation.set(-Math.PI / 2, 0, rand() * 6.3);
    pond.position.set(q.x, 0.05, q.y);
    worldGroup.add(pond);
    for (let k = 0; k < 3; k++) { const a = rand() * 6.3; place(reedMat, q.x + Math.cos(a) * q.r * 0.95, q.y + Math.sin(a) * q.r * 0.95, 0.9, 1.5); }
    family(q.x, q.y, q.r * 0.55);
  }
  for (const a of map.areas) { // real ponds and canals near the route
    if (ducks.length > 14 || a.kind !== 'water' || !inWorld((a.minX + a.maxX) / 2, (a.minY + a.maxY) / 2)) continue;
    for (let t = 0; t < 12; t++) {
      const x = a.minX + rand() * (a.maxX - a.minX), y = a.minY + rand() * (a.maxY - a.minY);
      if ([[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([dx, dy]) => map.surfaceAt(x + dx, y + dy).kind === 'water')) { family(x, y, 2); break; }
    }
  }
  const keep = (x, y) => inWorld(x, y) && !inLandmark(x, y) && !inPond(x, y);

  crossed = new Set();
  for (let d = 0; d <= route.total; d += 1) for (const off of [-3, -1.8, 0, 1.8, 3]) {
    const { x, y } = lanePos(d, off), b = map.buildingAt(x, y);
    if (b) crossed.add(b);
  }
  // Buildings with thick ink edges
  const town = buildBuildings(map, keep, toonRamp, crossed);
  worldGroup.add(town.group, new LineSegments2(new LineSegmentsGeometry().setPositions(town.edges), inkMat));

  // Street life: trees, lamps, tulips, parked bikes and bins
  const treeSpots = map.trees.filter((t) => keep(t.x, t.y)).map((t) => [t.x, t.y]);
  for (const a of map.areas) {
    if ((a.kind !== 'green' && a.kind !== 'forest') || !inWorld((a.minX + a.maxX) / 2, (a.minY + a.maxY) / 2)) continue;
    const n = Math.min(40, Math.floor(a.size / (a.kind === 'forest' ? 120 : 600)));
    for (let k = 0; k < n; k++) {
      const x = a.minX + rand() * (a.maxX - a.minX), y = a.minY + rand() * (a.maxY - a.minY);
      if (keep(x, y) && pointInPoly(x, y, a.p) && map.surfaceAt(x, y).kind === a.kind) treeSpots.push([x, y]);
    }
  }
  // A row of trees along both sides of the route, like Eindhoven's leafy streets
  for (let d = 10; d < route.total; d += 12 + rand() * 8) {
    const pt = route.pointAt(d);
    for (const side of [-1, 1]) {
      if (rand() < 0.3) continue;
      const off = side * (5 + rand() * 3), x = pt.x + Math.cos(pt.angle + Math.PI / 2) * off, y = pt.y + Math.sin(pt.angle + Math.PI / 2) * off;
      if (keep(x, y) && open(x, y) && !map.buildingAt(x, y) && routeDist(x, y) > 4.5) treeSpots.push([x, y]);
    }
  }
  tallProps = []; leafTrees = [];
  const carpet = LEAF_COLORS.map(() => []); // fallen leaves under each autumn tree
  for (const [x, y] of treeSpots.slice(0, 3000)) {
    const h = 6 + rand() * 3, k = Math.floor(rand() * treeMats.length);
    tallProps.push(place(treeMats[k], x, y, h * 0.8, h));
    if (!k) continue;
    leafTrees.push({ x, y, h, k });
    for (let i = 0; i < 7; i++) { const a = rand() * 6.3, r = 0.4 + rand() * 2.6; carpet[k].push([x + Math.cos(a) * r, y + Math.sin(a) * r, rand() * 6.3]); }
  }
  const dummy = new THREE.Object3D();
  carpet.forEach((spots, k) => {
    if (!spots.length) return;
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.34), carpetMats[k], spots.length);
    spots.forEach(([x, y, a], i) => {
      dummy.position.set(x, 0.02 + (i % 5) * 0.002, y); dummy.rotation.set(-Math.PI / 2, 0, a); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    worldGroup.add(mesh);
  });
  // Benches (now and then with a bin) along footpaths and quiet streets, and bushes along the pavements
  alongRoads(['path', 'minor'], 85, 1.8, (x, y) => {
    if (routeDist(x, y) < 4) return;
    place(benchMat, x, y, 1.9, 1.2);
    if (rand() < 0.4) place(binMats[1], x + 1.5, y, 0.7, 0.95);
  });
  alongRoads(['minor', 'path'], 38, 2.8, (x, y) => { if (routeDist(x, y) > 4) place(bushMats[Math.floor(rand() * bushMats.length)], x, y, 1.7, 1.1); });
  for (const q of ponds) { // a bench to watch the ducks from
    const a = rand() * 6.3, x = q.x + Math.cos(a) * (q.r + 1.6), y = q.y + Math.sin(a) * (q.r + 1.6);
    if (isOpen(x, y)) place(benchMat, x, y, 1.9, 1.2);
  }
  populateWalkers();
  alongRoads(['minor', 'major'], 32, 1.1, (x, y) => tallProps.push(place(lampMat, x, y, 1.2, 4.8)));
  alongRoads(['cycleway'], 55, 1.6, (x, y) => place(tulipMat, x, y, 1.8, 1.05));
  alongRoads(['cycleway'], 130, 0.8, (x, y) => place(bikeSignMat, x, y, 0.55, 1.65));
  alongRoads(['minor'], 160, 1.0, (x, y) => place(mailboxMat, x, y, 0.5, 1.0));
  alongRoads(['minor', 'path'], 110, 2.6, (x, y) => { if (routeDist(x, y) > 3.5) place(catMats[Math.floor(rand() * catMats.length)], x, y, 0.5, 0.58, rand() < 0.5); });
  parkCars();
  for (const b of map.buildings) {
    if (!keep((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2) || b.i % 3 === 2 || (b.i % 3 === 1 && b.i % 2) || crossed.has(b)) continue;
    const p = b.p;
    let best = null;
    for (let i = 0; i < p.length - 2; i += 2) {
      const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      if (len > 3 && (!best || len > best.len)) best = { i, len };
    }
    if (!best) continue;
    const { i, len } = best, dx = (p[i + 2] - p[i]) / len, dy = (p[i + 3] - p[i + 1]) / len;
    for (const sgn of [1, -1]) {
      const mx = (p[i] + p[i + 2]) / 2 + dy * 0.9 * sgn, my = (p[i + 1] + p[i + 3]) / 2 - dx * 0.9 * sgn;
      if (!open(mx, my) || map.buildingAt(mx, my)) continue;
      if (b.i % 3 === 1) { place(pumpkinMat, mx, my, 0.8, 0.7); break; } // autumn: pumpkins by the front door
      place(bikeOf(parkedColors[b.i % parkedColors.length]), mx - dx * 1.2, my - dy * 1.2, 1.8, 1.1, b.i % 2 === 0);
      place(binMats[b.i % binMats.length], mx + dx * 1.4, my + dy * 1.4, 0.8, 1.1);
      if (b.i % 4 === 0) place(pumpkinMat, mx + dx * 2.5, my + dy * 2.5, 0.7, 0.6);
      break;
    }
  }

  // Race course: checkpoint rings and a finish arch with the destination's name
  const every = Math.max(200, route.total / 18);
  checkpoints = [];
  for (let d = every; d < route.total - 60; d += every) checkpoints.push({ d, ...route.pointAt(d) });
  checkpoints.push({ d: route.total, ...route.pointAt(route.total), finish: true });
  const ringMat = toon({ color: '#ffd23f' });
  for (const cp of checkpoints) {
    if (cp.finish) continue;
    const ring = new THREE.Group();
    ring.add(new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.3, 10, 48), ringMat));
    ring.add(new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.42, 10, 48), inkHull));
    ring.position.set(cp.x, 3.1, cp.y);
    ring.rotation.y = Math.PI / 2 - cp.angle;
    ring.visible = false;
    worldGroup.add(ring);
    cp.ring = ring;
  }
  // Things on the road: dodge or jump cones, bins and puddles, jump the roadworks barriers,
  // ride through a ⚡ for a burst of speed, pick up 🎾 to throw, and collect ⭐ for points
  obstacles = []; stars = [];
  const putOn = (d, lane, kind) => {
    const { x, y, angle } = lanePos(d, lane * LANE);
    let obj;
    if (kind === 'puddle') {
      obj = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.25), puddleMat);
      obj.rotation.set(-Math.PI / 2, 0, -angle);
      obj.position.set(x, 0.04, y);
      worldGroup.add(obj);
    } else if (kind === 'boost') obj = place(boostMat, x, y, 1.3, 1.3);
    else if (kind === 'balls') obj = place(ballsMat, x, y, 1.0, 0.8);
    else if (kind === 'barrier') { const c = lanePos(d, 0); obj = place(barrierMat, c.x, c.y, 3 * LANE + 1.8, 1.4); }
    else obj = place(kind === 'cone' ? coneMat : binMats[0], x, y, kind === 'cone' ? 0.8 : 0.9, kind === 'cone' ? 1.05 : 1.2);
    obstacles.push({ d, lane, kind, obj, hit: false });
  };
  // high: floating over an obstacle, only reachable with a jump
  const putStar = (d, lane, high = false) => {
    const { x, y } = lanePos(d, lane * LANE);
    stars.push({ d, lane, high, h: high ? 1.75 : 0.35, obj: place(starMat, x, y, 0.75, 0.75) });
  };
  let lastBarrier = 0, prev = 30;
  for (let d = 70; d < route.total - 50; d += 36 + rand() * 28) {
    const lane = Math.floor(rand() * 3) - 1, r = rand();
    if (d > 150 && d - lastBarrier > 320 && rand() < 0.3) { // a barrier, with a star above it for a good jump
      putOn(d, 0, 'barrier'); putStar(d, lane, true);
      lastBarrier = d;
    } else {
      const kind = r < 0.3 ? 'cone' : r < 0.47 ? 'bin' : r < 0.67 ? 'puddle' : r < 0.85 ? 'boost' : 'balls';
      putOn(d, lane, kind);
      if ((kind === 'cone' || kind === 'bin') && rand() < 0.35) putStar(d, lane, true);
      if (rand() < 0.3) putOn(d, lane === 1 ? -1 : lane + 1, rand() < 0.6 ? 'boost' : 'balls'); // something tempting in the next lane
    }
    // A trail of stars in the gap before this spot
    if (d - prev > 26) { const sl = Math.floor(rand() * 3) - 1; for (let k = 0; k < 5; k++) putStar(prev + 8 + k * 3, sl); }
    prev = d;
  }

  // Pigeons pecking on the road (they flap off as riders come) and heaps of leaves to swoosh through
  const clear = (d) => !obstacles.some((o) => Math.abs(o.d - d) < 9);
  pigeons = []; leafPiles = [];
  const flocks = [];
  for (let d = 90; d < route.total - 40; d += 110 + rand() * 90) {
    if (!clear(d)) continue;
    const lane = Math.floor(rand() * 3) - 1;
    flocks.push(d);
    for (let k = 0, n = 3 + Math.floor(rand() * 3); k < n; k++) {
      const pos = lanePos(d + (rand() - 0.5) * 3, lane * LANE + (rand() - 0.5) * 2.2);
      const sprite = place(pigeonMats[0], pos.x, pos.y, 0.5, 0.42, rand() < 0.5);
      pigeons.push({ sprite, x: pos.x, y: pos.y, h: 0, fly: -1, vx: 0, vz: 0, vy: 0, peck: rand() * 6.3 });
    }
  }
  for (let d = 130; d < route.total - 40; d += 80 + rand() * 70) {
    if (!clear(d) || flocks.some((f) => Math.abs(f - d) < 10)) continue;
    const lane = Math.floor(rand() * 3) - 1, pos = lanePos(d, lane * LANE);
    leafPiles.push({ d, lane, done: false, obj: place(leafPileMat, pos.x, pos.y, 1.5, 0.75) });
  }

  const fin = checkpoints.at(-1), arch = new THREE.Group();
  for (const s of [-4.2, 4.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.6, 0.35), toon({ color: '#ffffff' }));
    post.position.set(s, 2.3, 0);
    const outline = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.75, 0.5), inkHull);
    outline.position.copy(post.position);
    arch.add(post, outline);
  }
  const flag = document.createElement('canvas'); flag.width = 512; flag.height = 96;
  const g = flag.getContext('2d');
  for (let x = 0; x < 16; x++) for (let y = 0; y < 3; y++) { g.fillStyle = (x + y) % 2 ? '#ffffff' : INK; g.fillRect(x * 32, y * 32, 32, 32); }
  g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(0, 0, 512, 96);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 1.65), new THREE.MeshBasicMaterial({ map: T.toTexture(flag), side: THREE.DoubleSide }));
  banner.position.set(0, 4.3, 0);
  arch.add(banner);
  const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 192;
  const s = sign.getContext('2d'), name = last ? def.name.toUpperCase() : `STAGE ${stage + 1} OF ${n}`;
  s.font = `${name.length > 16 ? 96 : 120}px "Bangers", sans-serif`; s.textAlign = 'center'; s.textBaseline = 'middle';
  s.lineWidth = 18; s.strokeStyle = INK; s.strokeText(name, 512, 100);
  s.fillStyle = '#ffd23f'; s.fillText(name, 512, 100);
  const labelMat = new THREE.SpriteMaterial({ map: T.toTexture(sign), fog: false });
  labelMat.userData.own = true;
  const label = new THREE.Sprite(labelMat);
  label.scale.set(10, 1.9, 1);
  label.position.set(0, 6.4, 0);
  arch.add(label);
  // Podium for the prize-giving, just before the finish line, with the destination behind it
  const fa = finishAngle(), fx = Math.cos(fa), fy = Math.sin(fa), rx = -fy, ry = fx; // r: screen-right as you look at it
  const px = fin.x - fx * 5, py = fin.y - fy * 5;
  podium = new THREE.Group();
  podium.position.set(px, 0, py);
  podium.rotation.y = Math.atan2(-fx, -fy); // its numbered front faces the riders coming in
  const steps = [[0, 1.2, '#ffd23f', '1'], [-1.65, 0.85, '#cfd6dc', '2'], [1.65, 0.55, '#d08a4a', '3']];
  for (const [x, h, color, num] of steps) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 1.4), toon({ color }));
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.75, h + 0.15, 1.55), inkHull);
    box.position.set(x, h / 2, 0); hull.position.copy(box.position);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g2 = c.getContext('2d');
    g2.font = '112px "Bangers", sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.lineWidth = 12; g2.strokeStyle = INK; g2.strokeText(num, 64, 70); g2.fillStyle = '#ffffff'; g2.fillText(num, 64, 70);
    const size = Math.min(0.75, h * 0.8);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: T.toTexture(c), transparent: true }));
    label.position.set(x, h / 2, 0.71);
    podium.add(box, hull, label);
  }
  podium.visible = false;
  worldGroup.add(podium);
  podiumSpots = steps.map(([x, h]) => ({ x: px + rx * x, y: py + ry * x, h }));
  let back = 9; // the camera stands back from the podium, closer if a house is in the way
  while (back > 4 && solid(px - fx * back, py - fy * back)) back -= 0.5;
  podiumCam = { x: px - fx * back, y: py - fy * back };
  podiumLook = { x: px, y: py };
  arch.position.set(fin.x, 0, fin.y);
  arch.rotation.y = Math.PI / 2 - finishAngle();
  worldGroup.add(arch);
}

// Cars parked along the edges of quiet streets (never on the race road, never across a junction)
function parkCars() {
  let n = 0;
  for (const r of map.roads) {
    if ((r.cls !== 'minor' && r.cls !== 'service') || !inWorld((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2)) continue;
    for (let i = 0; i < r.p.length - 2 && n < 70; i += 2) {
      const ax = r.p[i], ay = r.p[i + 1], dx = r.p[i + 2] - ax, dy = r.p[i + 3] - ay, len = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      for (let d = 7 + rand() * 10; d < len - 7; d += 6 + rand() * 18) {
        if (rand() < 0.45) continue;
        const side = rand() < 0.5 ? 1 : -1, off = (r.hw - 1.05) * side;
        const x = ax + (dx * d) / len - (dy / len) * off, y = ay + (dy * d) / len + (dx / len) * off;
        if (!inWorld(x, y) || routeDist(x, y) < 6 || solid(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2) || solid(x - Math.cos(a) * 2.2, y - Math.sin(a) * 2.2)) continue;
        const car = new THREE.Group(), paint = carMats[Math.floor(rand() * carMats.length)];
        const part = (geo, mat, px, py, pz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); car.add(m); };
        part(carGeo.body, paint, 0, 0.62); part(carGeo.bodyHull, inkHull, 0, 0.62);
        part(carGeo.cab, carGlass, -0.2, 1.28); part(carGeo.cabHull, inkHull, -0.2, 1.28); part(carGeo.roof, paint, -0.2, 1.6);
        for (const wx of [-1.3, 1.3]) for (const wz of [-0.8, 0.8]) part(carGeo.wheel, carTyre, wx, 0.34, wz);
        car.position.set(x, 0, y);
        car.rotation.y = -a + (rand() < 0.5 ? Math.PI : 0);
        worldGroup.add(car);
        n++;
        d += 4.5;
      }
    }
  }
}

// Walk along each street and drop props beside it
function alongRoads(classes, every, offset, fn) {
  for (const r of map.roads) {
    if (!classes.includes(r.cls) || !inWorld((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2)) continue;
    let acc = every * rand(), side = 1;
    for (let i = 0; i < r.p.length - 2; i += 2) {
      const ax = r.p[i], ay = r.p[i + 1], dx = r.p[i + 2] - ax, dy = r.p[i + 3] - ay, len = Math.hypot(dx, dy);
      for (let d = acc; d < len; d += every) {
        const x = ax + (dx * d) / len - (dy / len) * (r.hw + offset) * side, y = ay + (dy * d) / len + (dx / len) * (r.hw + offset) * side;
        if (inWorld(x, y) && open(x, y) && !map.buildingAt(x, y)) fn(x, y);
        side = -side;
      }
      acc = (acc - len) % every; if (acc < 0) acc += every;
    }
  }
}

// ---------- ground: comic street-map tiles, drawn on demand around the camera ----------
const ground = new Map();
const GROUND_R = 300, GROUND_PPM = 6;
const chunkInWorld = (gx, gy) => {
  const k = CHUNK_M / CELL;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (world.has(`${gx * k + i},${gy * k + j}`)) return true;
  return false;
};
function disposeTile(t) { scene.remove(t); t.geometry.dispose(); t.material.map.dispose(); t.material.dispose(); }
function updateGround(x, y, force = false) {
  const want = [];
  for (let gx = Math.floor((x - GROUND_R) / CHUNK_M); gx <= Math.floor((x + GROUND_R) / CHUNK_M); gx++)
    for (let gy = Math.floor((y - GROUND_R) / CHUNK_M); gy <= Math.floor((y + GROUND_R) / CHUNK_M); gy++) {
      const key = gx + ',' + gy, d = Math.hypot((gx + 0.5) * CHUNK_M - x, (gy + 0.5) * CHUNK_M - y);
      if (d < GROUND_R + 64 && !ground.has(key) && chunkInWorld(gx, gy)) want.push([d, gx, gy, key]);
    }
  want.sort((a, b) => a[0] - b[0]);
  for (const [, gx, gy, key] of want.slice(0, force ? want.length : 2)) {
    const c = document.createElement('canvas');
    c.width = c.height = CHUNK_M * GROUND_PPM;
    drawChunk(c.getContext('2d'), map, gx, gy, { ppm: GROUND_PPM, buildings: false, trees: false, detail: true });
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(CHUNK_M + 0.05, CHUNK_M + 0.05), new THREE.MeshBasicMaterial({ map: T.toTexture(c) }));
    tile.rotation.x = -Math.PI / 2;
    tile.position.set((gx + 0.5) * CHUNK_M, 0, (gy + 0.5) * CHUNK_M);
    scene.add(tile);
    ground.set(key, tile);
  }
  for (const [key, t] of ground) {
    if (Math.hypot(t.position.x - x, t.position.z - y) > GROUND_R + 220) { disposeTile(t); ground.delete(key); }
  }
}

buildWorld(ROUTES.find((r) => r.id === 'nettorama'));
updateGround(startSpot.x, startSpot.y, true);

// ---------- sky: comic sun, clouds and a plane coming in to land at the airport next door ----------
const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sunSprite(), fog: false }));
sunSprite.scale.set(110, 110, 1);
sunSprite.position.copy(sun.position).normalize().multiplyScalar(1100);
scene.add(sunSprite);
const cloudMat = new THREE.SpriteMaterial({ map: T.cloudSprite(), fog: false, depthWrite: false });
for (let k = 0; k < 16; k++) {
  const a = rand() * Math.PI * 2, d = 650 + rand() * 350, w = 120 + rand() * 100;
  const s = new THREE.Sprite(cloudMat);
  s.scale.set(w, w / 2, 1);
  s.position.set(Math.cos(a) * d, 120 + rand() * 110, Math.sin(a) * d);
  scene.add(s);
}
const plane = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.planeSprite(), fog: false }));
plane.scale.set(60, 22.5, 1);
scene.add(plane);

// Autumn leaves letting go of the trees around you, tumbling down and lying on the ground for a moment.
// Each material spins at its own pace, so the leaves tumble.
const leafMats = leafTex.map((t) => t && [0, 1, 2].map(() => {
  const m = new THREE.SpriteMaterial({ map: t, fog: true });
  m.userData.spin = (rand() < 0.5 ? -1 : 1) * (1 + rand() * 2.5);
  return m;
}));
const leaves = Array.from({ length: 170 }, () => {
  const s = new THREE.Sprite(leafMats[1][0]), size = 0.22 + rand() * 0.18;
  s.scale.set(size, size, 1);
  s.visible = false;
  s.userData = { fall: 0.6 + rand() * 0.8, sway: 0.5 + rand() * 1.2, phase: rand() * 6.3, rest: rand() * 4, vx: 0, vy: 0, vz: 0 };
  scene.add(s);
  return s;
});
let nearTrees = [], nearAt = -1e9;
function updateLeaves(dt, now) {
  for (const set of leafMats) if (set) for (const m of set) m.rotation += m.userData.spin * dt;
  const t = now / 1000;
  if (now - nearAt > 700) { // the autumn trees close to you
    nearAt = now;
    nearTrees = leafTrees.filter((tr) => Math.abs(tr.x - camLook.x) < 45 && Math.abs(tr.y - camLook.z) < 45);
  }
  for (const s of leaves) {
    const u = s.userData, p = s.position;
    if (u.rest > 0) { // lying on the ground (or waiting to fall)
      u.rest -= dt;
      if (u.rest > 0) continue;
      if (!nearTrees.length) { s.visible = false; u.rest = 0.5; continue; }
      const tr = nearTrees[Math.floor(rand() * nearTrees.length)], a = rand() * 6.3, r = rand() * tr.h * 0.32;
      p.set(tr.x + Math.cos(a) * r, tr.h * (0.45 + rand() * 0.4), tr.y + Math.sin(a) * r);
      s.material = leafMats[tr.k][Math.floor(rand() * 3)];
    }
    p.y += (u.vy - u.fall) * dt;
    p.x += (Math.sin(t * u.sway + u.phase) * 0.7 + 0.3 + u.vx) * dt; // a light breeze
    p.z += (Math.cos(t * u.sway * 0.8 + u.phase) * 0.5 + u.vz) * dt;
    u.vy = Math.max(0, u.vy - 7 * dt); u.vx *= 1 - Math.min(1, 2 * dt); u.vz *= 1 - Math.min(1, 2 * dt);
    if (p.y <= 0.06) { p.y = 0.06; u.rest = 2 + rand() * 4; }
    s.visible = camera.position.distanceToSquared(p) > 9; // never a giant leaf right on the lens
  }
}

// Pigeons take off when a rider comes close: up and away to the side, wings flapping
function updatePigeons(dt, now) {
  const riders = [player, ...racers.map((r) => r.p)];
  for (const g of pigeons) {
    const s = g.sprite;
    if (g.fly < 0) {
      s.position.y = Math.max(0, Math.sin(now / 260 + g.peck)) * 0.05; // pecking
      if (state === 'menu' || !riders.some((r) => Math.hypot(r.x - g.x, r.y - g.y) < 9)) continue;
      const away = Math.atan2(g.y - player.y, g.x - player.x) + (rand() - 0.5) * 1.6, sp = 3 + rand() * 2;
      Object.assign(g, { fly: 0, vx: Math.cos(away) * sp, vz: Math.sin(away) * sp, vy: 2.2 + rand() * 1.2 });
    }
    g.fly += dt;
    if (g.fly > 5) { s.visible = false; continue; }
    g.x += g.vx * dt; g.y += g.vz * dt; g.h += g.vy * dt;
    s.position.set(g.x, g.h, g.y);
    s.material = pigeonMats[1 + (Math.floor(g.fly * 14) % 2)];
    const w = Math.abs(s.scale.x);
    s.scale.x = movesLeft(g.x, g.h, g.y, g.vx, g.vz) ? -w : w;
  }
}

// Ride through a heap of leaves and it bursts into the air
function updateLeafPiles() {
  if (state !== 'race') return;
  for (const pile of leafPiles) {
    if (pile.done) continue;
    const hit = [{ d: player.d, off: player.off }, ...racers].some((r) => Math.abs(r.d - pile.d) < 0.9 && Math.abs(r.off - pile.lane * LANE) < 1.1);
    if (!hit) continue;
    pile.done = true;
    pile.obj.visible = false;
    burstLeaves(pile.obj.position.x, pile.obj.position.z, 26);
  }
}

// Throw up to n leaves (those lying around or waiting to fall) into the air at x, y
function burstLeaves(x, y, n) {
  for (const s of leaves) {
    const u = s.userData;
    if (n <= 0) break;
    if (u.rest <= 0 && s.position.y > 0.5) continue; // already falling
    const a = rand() * 6.3, sp = 1 + rand() * 2.5;
    s.position.set(x + Math.cos(a) * 0.4, 0.3, y + Math.sin(a) * 0.4);
    s.material = leafMats[1 + Math.floor(rand() * 4)][Math.floor(rand() * 3)];
    Object.assign(u, { rest: 0, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 4 + rand() * 3 });
    n--;
  }
}

// Duck families paddle in circles: mum in front, ducklings in a row behind. They quack when you ride by.
function updateDucks(dt, now) {
  for (const f of ducks) {
    f.a += f.w * dt;
    const swim = (o, lag, k) => {
      const a = f.a - lag, x = f.x + Math.cos(a) * f.r, y = f.y + Math.sin(a) * f.r;
      o.position.set(x, 0.05 + Math.abs(Math.sin(now / 300 + k)) * 0.04, y);
      const vx = -Math.sin(a) * f.w, vz = Math.cos(a) * f.w, w = Math.abs(o.scale.x);
      o.scale.x = movesLeft(x, 0.3, y, vx, vz) ? -w : w; // drawn facing right
    };
    swim(f.mom, 0, 0);
    f.kids.forEach((k, i) => swim(k, (0.55 + i * 0.4) / Math.max(1, f.r), i + 1));
    const near = Math.hypot(player.x - f.x, player.y - f.y) < 16 && state !== 'menu';
    if (near && !f.near) f.quackUntil = now + 1600;
    f.near = near;
    f.quack.visible = f.quackUntil > now;
    if (f.quack.visible) f.quack.position.set(f.mom.position.x, 0.9, f.mom.position.z);
  }
}

// ---------- the family: paper cutouts with front / side / back drawings, walking and riding ----------
const loader = new THREE.TextureLoader();
async function viewSet(prefix) {
  const mats = await Promise.all(['front', 'side', 'back'].map(async (v) => {
    const tex = await loader.loadAsync(asset(`../assets/characters/${prefix}_${v}.webp`));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return spriteMat(tex);
  }));
  return { front: mats[0], side: mats[1], back: mats[2] };
}
const shadowTex = T.blobShadow();
const people = await Promise.all(FAMILY.map(async (f, k) => {
  const [walk, ride] = await Promise.all([viewSet(f.id), f.dog ? null : viewSet(`${f.id}_ride`)]);
  const sprite = new THREE.Sprite(walk.front);
  sprite.center.set(0.5, 0);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(sprite, shadow);
  const p = { ...f, walk, ride, sprite, shadow, x: 0, y: 0, heading: 0, speed: 0, walked: 0, riding: false, phase: k };
  if (f.line) {
    p.lines = { chat: T.bubble(f.line, f.thought), pass: f.pass && T.bubble(f.pass), cheer: !f.dog && T.bubble('Go go go!') };
    p.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: p.lines.chat, depthTest: false }));
    p.bubble.scale.set(2.6, 1.3, 1);
    p.bubble.center.set(0.5, 0);
    p.bubble.renderOrder = 10;
    p.bubble.visible = false;
    scene.add(p.bubble);
  }
  return p;
}));

// Neighbours walking their dogs up and down the pavements beside the route

const walkerShadow = Object.assign(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }), { shared: true });
function populateWalkers() {
  walkers = [];
  if (!walkerViews) return;
  const streets = map.roads.filter((r) => (r.cls === 'path' || r.cls === 'minor' || r.cls === 'service') && inWorld((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2));
  for (let d = 30; d < route.total && walkers.length < 18; d += 55 + rand() * 50) {
    const pt = route.pointAt(d);
    const near = streets.filter((r) => r.minX < pt.x + 45 && r.maxX > pt.x - 45 && r.minY < pt.y + 45 && r.maxY > pt.y - 45);
    for (let tries = 0; tries < 6 && near.length; tries++) {
      const r = near[Math.floor(rand() * near.length)], i = 2 * Math.floor(rand() * (r.p.length / 2 - 1));
      const w = { road: r, i, t: rand(), dir: rand() < 0.5 ? 1 : -1, off: r.cls === 'path' ? 0.4 : (r.hw + 1.4) * (rand() < 0.5 ? 1 : -1), v: 1.0 + rand() * 0.4 };
      const pos = walkerAt(w);
      if (!pos || map.buildingAt(pos.x, pos.y) || !inWorld(pos.x, pos.y) || routeDist(pos.x, pos.y) < 4) continue;
      const views = walkerViews[walkers.length % walkerViews.length];
      const sprite = new THREE.Sprite(views.front);
      sprite.center.set(0.5, 0);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), walkerShadow);
      shadow.rotation.x = -Math.PI / 2;
      const woof = new THREE.Sprite(woofMat);
      woof.scale.set(1.8, 0.9, 1); woof.center.set(0.5, 0); woof.renderOrder = 10; woof.visible = false;
      worldGroup.add(sprite, shadow, woof);
      walkers.push(Object.assign(w, { walk: views, riding: false, h: 1.72, sprite, shadow, woof, woofUntil: 0, near: false, walked: rand() * 9, ...pos }));
      break;
    }
  }
}
// Where a walker is: t of the way along road segment i, `off` meters to the side
function walkerAt(w) {
  const p = w.road.p, ax = p[w.i], ay = p[w.i + 1], dx = p[w.i + 2] - ax, dy = p[w.i + 3] - ay, len = Math.hypot(dx, dy);
  if (len < 0.5) return null;
  return { x: ax + dx * w.t - (dy / len) * w.off, y: ay + dy * w.t + (dx / len) * w.off, heading: Math.atan2(dy, dx) + (w.dir < 0 ? Math.PI : 0), len };
}
function updateWalkers(dt, now) {
  for (const w of walkers) {
    w.t += (w.dir * w.v * dt) / Math.max(0.5, w.len);
    if (w.t > 1 || w.t < 0) { // on to the next stretch of the street, or turn around at its end
      const n = w.road.p.length / 2 - 1, next = w.i / 2 + (w.t > 1 ? 1 : -1);
      if (next >= 0 && next < n) { w.i = next * 2; w.t = w.t > 1 ? 0 : 1; } else { w.dir = -w.dir; w.t = Math.max(0, Math.min(1, w.t)); }
    }
    const pos = walkerAt(w);
    if (!pos || map.buildingAt(pos.x, pos.y)) { w.dir = -w.dir; w.t = Math.max(0, Math.min(1, w.t)); continue; }
    Object.assign(w, pos);
    w.walked += w.v * dt;
    faceCamera(w);
    w.sprite.position.set(w.x, Math.abs(Math.sin(w.walked * 2.4)) * 0.05, w.y);
    w.shadow.position.set(w.x, 0.03, w.y);
    const near = state !== 'menu' && Math.hypot(player.x - w.x, player.y - w.y) < 8;
    if (near && !w.near) w.woofUntil = now + 1300; // the dog barks at you as you ride by
    w.near = near;
    w.woof.visible = w.woofUntil > now;
    if (w.woof.visible) w.woof.position.set(w.x, 1.2, w.y);
  }
}
walkerViews = await Promise.all([1, 2, 3, 4].map((i) => viewSet(`walker${i}`)));
populateWalkers();

// Pick the drawing that matches where the camera sees the character from
const camRight = new THREE.Vector3(), camFwd = new THREE.Vector3();
// Does something at (x, y, z) heading (hx, hz) move leftwards on screen? Worked out in perspective: walking
// toward or away from the camera off to one side moves you sideways on screen, not along the camera's right
function movesLeft(x, y, z, hx, hz) {
  const rx = x - camera.position.x, ry = y - camera.position.y, rz = z - camera.position.z;
  const side = rx * camRight.x + rz * camRight.z, depth = rx * camFwd.x + ry * camFwd.y + rz * camFwd.z;
  return (hx * camRight.x + hz * camRight.z) * depth - side * (hx * camFwd.x + hz * camFwd.z) < 0;
}
function faceCamera(p) {
  const views = p.riding ? p.ride : p.walk;
  const tx = camera.position.x - p.x, tz = camera.position.z - p.y, tl = Math.hypot(tx, tz) || 1;
  const fx = Math.cos(p.heading), fz = Math.sin(p.heading);
  const toward = (fx * tx + fz * tz) / tl;
  const mat = toward > 0.7 ? views.front : toward < -0.7 ? views.back : views.side;
  if (p.sprite.material !== mat) p.sprite.material = mat;
  const H = p.h * COMIC_SCALE * (p.riding ? 1.08 : 1);
  const img = mat.map.image, w = (H * img.width) / img.height;
  const facingLeft = mat === views.side && movesLeft(p.x, H / 2, p.y, fx, fz);
  p.sprite.scale.set(facingLeft ? -w : w, H, 1);
  p.shadow.scale.set(p.riding ? 2.2 : H * 0.6, p.riding ? 0.9 : H * 0.28, 1);
}


// ---------- controls: keyboard, or hold and swipe on phones ----------
const keys = {};
let touch = false;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape' && state !== 'menu') showMenu();
  if (!e.repeat && (e.code === 'ArrowLeft' || e.code === 'KeyA')) shiftLane(-1);
  if (!e.repeat && (e.code === 'ArrowRight' || e.code === 'KeyD')) shiftLane(1);
  if (!e.repeat && e.code === 'Space') { e.preventDefault(); jump(player); }
  if (!e.repeat && (e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Enter')) playerThrow();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const hold = { active: false, id: null, x0: 0, y0: 0 };
for (const type of ['touchstart', 'touchmove']) renderer.domElement.addEventListener(type, (e) => e.preventDefault(), { passive: false });
for (const type of ['contextmenu', 'selectstart', 'dblclick']) addEventListener(type, (e) => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || state === 'menu') return;
  touch = true;
  Object.assign(hold, { active: true, id: e.pointerId, x0: e.clientX, y0: e.clientY });
});
addEventListener('pointermove', (e) => {
  if (!hold.active || e.pointerId !== hold.id) return;
  const dx = e.clientX - hold.x0, dy = e.clientY - hold.y0;
  // Each swipe sideways moves one lane (jumping is the JUMP button)
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { shiftLane(Math.sign(dx)); hold.x0 = e.clientX; hold.y0 = e.clientY; }
});
const release = (e) => { if (e.pointerId === hold.id) hold.active = false; };
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  inkMat.resolution.set(innerWidth, innerHeight);
});

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- game state ----------
let state = 'menu', player = people[0], elapsed = 0, cpIndex = 0, julyFollows = false;
let camYaw = 0, playerAlong = 0;
let racers = [], finishOrder = [];
const laneMode = () => state === 'race' || state === 'countdown';
function shiftLane(dir) {
  if (laneMode()) player.lane = Math.max(-1, Math.min(1, player.lane + dir));
}
let balls = []; // tennis balls bouncing down the road
let run = { points: 0, combo: 0 }; // this stage's points; the combo grows with every trick and resets when you crash
const comboMult = () => Math.min(5, 1 + Math.floor(run.combo / 5));
function addPoints(n, label, small = false) {
  const got = n * comboMult();
  run.points += got; run.combo++;
  ui.pop(`+${got}${label ? ' ' + label : ''}`, small);
}
const breakCombo = () => { run.combo = 0; };
function jump(p) {
  if (state === 'race' && p.jumpT < 0 && p.stun <= 0) p.jumpT = 0;
}
function updateJump(p, dt) {
  if (p.jumpT >= 0) { p.jumpT += dt; if (p.jumpT >= JUMP_T) p.jumpT = -1; }
  const t = p.jumpT / JUMP_T;
  p.air = p.jumpT < 0 ? 0 : 4 * JUMP_H * t * (1 - t);
  p.stun = Math.max(0, p.stun - dt);
}
// Throw a tennis ball down your lane; it bounces along and knocks over the first rider (or cone) in its way
// back: tossed over the shoulder at someone behind (it rolls back toward them)
function throwBall(p, rider, extra, back = false) {
  const d = rider.d + (back ? -1.5 : 1);
  balls.push({ owner: p, d, prevD: d, off: rider.lane * LANE, v: back ? p.speed - extra : p.speed + extra, t: 0, seen: new Set(), obj: place(ballMat, 0, 0, 0.42, 0.42) });
  p.bubbleUntil = performance.now() + 900; p.bubbleMap = say.catch;
}
function playerThrow() {
  if (state !== 'race' || player.balls <= 0 || player.stun > 0) return;
  player.balls--;
  throwBall(player, player, 22);
}
const camLook = new THREE.Vector3(), camTarget = new THREE.Vector3();
const julyP = people.find((p) => p.dog);

// Records are for the whole trip, all stages added up
function best(id) { try { return Number(localStorage.getItem('mb3d.trip.' + id)) || null; } catch { return null; } }
function saveBest(id, t) { try { localStorage.setItem('mb3d.trip.' + id, String(t)); } catch { /* storage blocked */ } }
function bestScore(id) { try { return Number(localStorage.getItem('mb3d.score.' + id)) || 0; } catch { return 0; } }
function saveScore(id, n) { try { localStorage.setItem('mb3d.score.' + id, String(n)); } catch { /* storage blocked */ } }

// Place everyone. Race: two computer riders line up beside you, the rest wait at the finish to cheer.
// Menu: the family stands in a line-up at the start.
function setup(id, mode) {
  player = people.find((p) => p.id === id);
  const at = mode === 'race' ? raceStart : startSpot, h = at.angle, side = h + Math.PI / 2;
  racers = []; finishOrder = [];
  for (const p of people) Object.assign(p, { speed: 0, riding: false, racing: false, cheering: false, bubbleUntil: 0, jumpT: -1, air: 0, stun: 0, lift: 0 });
  if (podium) podium.visible = false;
  Object.assign(player, { x: at.x, y: at.y, heading: h, riding: mode === 'race', d: 0, prevD: 0, lane: 0, off: 0, boost: 0, balls: 2 });
  for (const o of obstacles) resetObstacle(o);
  for (const s of stars) { s.got = false; s.obj.visible = true; }
  for (const b of balls) worldGroup.remove(b.obj);
  balls = [];
  run = { points: 0, combo: 0 };
  const others = people.filter((p) => p !== player && !p.dog);
  if (mode === 'race') {
    const order = others.map((p) => [rand(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
    order.slice(0, 2).forEach((p, i) => {
      const lane = i ? 1 : -1;
      Object.assign(p, { riding: true, racing: true, heading: h, x: at.x + Math.cos(side) * lane * LANE, y: at.y + Math.sin(side) * lane * LANE });
      Object.assign(p, { boost: 0, balls: 2 }); // same start as you: they need pickups too
      racers.push({ p, d: 0, prevD: 0, lane, off: lane * LANE, base: i ? 11.5 : 11.1, phase: i * 2.1, lastGap: 0, done: false,
        seen: new Set(), nextThrow: 12 + i * 5 + Math.random() * 4 }); // seconds into the race before their first throw
    });
    const fin = route.pointAt(route.total), fa = finishAngle(), fs = fa + Math.PI / 2;
    order.slice(2).forEach((p, i) => {
      const off = (i % 2 ? 1 : -1) * (6 + Math.floor(i / 2) * 1.6);
      Object.assign(p, { cheering: true, heading: fa + Math.PI, x: fin.x + Math.cos(fs) * off, y: fin.y + Math.sin(fs) * off });
    });
  } else {
    others.forEach((p, k) => {
      const off = (k - 1.5) * 1.7;
      Object.assign(p, { heading: h + Math.PI, x: at.x + Math.cos(h) * 8 + Math.cos(side) * off, y: at.y + Math.sin(h) * 8 + Math.sin(side) * off });
    });
  }
  Object.assign(julyP, { x: at.x - Math.cos(h) * 2 + Math.cos(side) * 1.2, y: at.y - Math.sin(h) * 2 + Math.sin(side) * 1.2, heading: h });
  julyFollows = mode === 'race';
  for (const cp of checkpoints) if (cp.ring) cp.ring.visible = false;
  camYaw = h;
  camera.position.set(at.x - Math.cos(h) * 16, 13, at.y - Math.sin(h) * 16);
  camLook.set(at.x, 1, at.y);
}

function showMenu() {
  state = 'menu';
  setup(player.id, 'menu');
  ui.showStart(ROUTES.map((r) => ({ id: r.id, emoji: r.emoji, name: r.name, km: (r.length / 1000).toFixed(1), stages: stageCount(r.length), best: bestScore(r.id) })),
    startTrip);
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
let limit = 0;
let trip = null; // { id, def, stage, stages, time, points }: the whole ride start -> destination
function startTrip(id, routeId) {
  const def = ROUTES.find((r) => r.id === routeId);
  trip = { id, def, stage: 0, stages: stageCount(def.length), time: 0, points: 0 };
  startStage();
}
async function startStage() {
  const { def, stage, stages } = trip;
  if (def.id + ':' + stage !== worldKey) { // build the streets along this stage first
    state = 'loading';
    ui.loading(stages > 1 ? `Building stage ${stage + 1} of ${stages} to ${def.name}…` : `Building the way to ${def.name}…`);
    await nextFrame();
    buildWorld(def, stage);
    updateGround(raceStart.x, raceStart.y, true);
    ui.loading(null);
  }
  setup(trip.id, 'race');
  state = 'countdown';
  elapsed = 0; cpIndex = 0; playerAlong = 0;
  limit = timeLimit(route.total);
  if (checkpoints[0].ring) checkpoints[0].ring.visible = true;
  ui.racing();
  ui.countdown(() => { if (state === 'countdown') state = 'race'; });
}
const PLACES = ['🥇 1st place!', '🥈 2nd place!', '🥉 3rd place!'];
function finishRace() {
  state = 'finished';
  ui.arrow(null);
  trip.time += elapsed;
  const place = finishOrder.length;
  const beatBy = finishOrder.map((r) => r.p.name).join(' and ');
  const who = place ? `${beatBy} got there first.` : 'You beat everyone!';
  // Finish bonus: your place, plus 2 points for every second left on the clock
  const bonus = PLACE_BONUS[place] + Math.round((limit - elapsed) * 2);
  const stagePts = run.points + bonus;
  trip.points += stagePts;
  const pts = `⭐ ${trip.points.toLocaleString('en')} points`;
  if (trip.stage < trip.stages - 1) { // more stages to go
    ui.showFinish(`Stage ${trip.stage + 1} of ${trip.stages} ✓`, trip.time,
      `${PLACES[place]} ${who} This stage: ${fmtTime(elapsed)} · +${stagePts} points (finish bonus ${bonus})`,
      () => { trip.stage++; startStage(); }, showMenu, 'Next stage ▶', pts);
    return;
  }
  const prevPts = bestScore(trip.def.id), high = trip.points > prevPts;
  if (high) saveScore(trip.def.id, trip.points);
  const prev = best(trip.def.id), record = !prev || trip.time < prev;
  if (record) saveBest(trip.def.id, trip.time);
  const note = `${who} Finish bonus +${bonus}. ` + (high ? '🏆 New high score!' : `High score: ${prevPts.toLocaleString('en')}`) + (record ? ' ⏱ Best time!' : '');
  // Everyone still riding is placed by how far they got
  const rest = racers.filter((r) => !finishOrder.includes(r)).sort((a, b) => b.d - a.d);
  startPodium([...finishOrder.map((r) => r.p), player, ...rest.map((r) => r.p)]);
  setTimeout(() => {
    if (state === 'podium') ui.showFinish(trip.stages > 1 ? `${trip.def.emoji} Made it! ${PLACES[place]}` : PLACES[place], trip.time, note, () => startTrip(trip.id, trip.def.id), showMenu, undefined, pts, true);
  }, 2800);
}
// The prize-giving: the top three step up onto the podium, confetti rains down, the camera turns to look
const podiumLines = [T.bubble('Yesss!'), T.bubble('So close!'), T.bubble('Next time!')];
function startPodium(order) {
  state = 'podium';
  podium.visible = true;
  ui.warn(false);
  for (const b of balls) worldGroup.remove(b.obj);
  balls = [];
  const fa = finishAngle(), now = performance.now();
  order.slice(0, 3).forEach((p, i) => {
    const spot = podiumSpots[i];
    Object.assign(p, { x: spot.x, y: spot.y, lift: spot.h, riding: false, speed: 0, heading: fa + Math.PI, stun: 0, jumpT: -1, air: 0,
      cheering: i === 0, bubbleUntil: Infinity, bubbleMap: podiumLines[i] }); // the winner jumps for joy; the bubbles stay up
  });
  for (const c of confetti) { c.position.set(podiumLook.x + (Math.random() - 0.5) * 8, 2 + Math.random() * 7, podiumLook.y + (Math.random() - 0.5) * 8); c.visible = true; }
}
const confettiMats = ['#e8453c', '#ffd23f', '#2f6fd6', '#3d8a3a', '#f28ab2', '#ffffff'].map((color) => {
  const c = document.createElement('canvas'); c.width = 16; c.height = 10;
  const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 16, 10);
  const m = new THREE.SpriteMaterial({ map: T.toTexture(c) });
  m.userData.spin = (rand() < 0.5 ? -1 : 1) * (3 + rand() * 4);
  return m;
});
const confetti = Array.from({ length: 150 }, (_, k) => {
  const c = new THREE.Sprite(confettiMats[k % confettiMats.length]);
  c.scale.set(0.2, 0.12, 1);
  c.visible = false;
  c.userData = { fall: 1.2 + rand() * 1.2, sway: 1 + rand() * 2, phase: rand() * 6.3 };
  scene.add(c);
  return c;
});
function updateConfetti(dt, now) {
  if (state !== 'podium') { if (confetti[0].visible) for (const c of confetti) c.visible = false; return; }
  for (const m of confettiMats) m.rotation += m.userData.spin * dt;
  for (const c of confetti) {
    const u = c.userData, q = c.position;
    q.y -= u.fall * dt;
    q.x += Math.sin(now / 1000 * u.sway + u.phase) * 0.8 * dt;
    q.z += Math.cos(now / 1000 * u.sway + u.phase) * 0.8 * dt;
    if (q.y < 0.05) q.set(podiumLook.x + (Math.random() - 0.5) * 8, 7 + Math.random() * 2, podiumLook.y + (Math.random() - 0.5) * 8);
  }
}
function timeUp() {
  state = 'finished';
  ui.arrow(null);
  const left = Math.max(0, route.total - playerAlong);
  ui.showFinish("⏰ Time's up!", elapsed, `${left >= 1000 ? (left / 1000).toFixed(1) + ' km' : Math.round(left) + ' m'} to go. Try this stage again!`,
    startStage, showMenu, '↻ Try again', `⭐ ${trip.points.toLocaleString('en')} points so far`);
}

// ---------- race road: lanes, obstacles and boosts ----------
const hitLine = { cone: T.bubble('Oops!'), bin: T.bubble('Oof!'), puddle: T.bubble('Splash!'), boost: T.bubble('Wheee!'), balls: T.bubble('More balls!'), barrier: T.bubble('Ouch!') };
const say = { catch: T.bubble('Catch!'), bonk: T.bubble('Hey!!'), hup: T.bubble('Hup!') };
const PICKUP = { boost: true, balls: true };
function resetObstacle(o) {
  o.hit = false;
  o.obj.visible = true;
  if (o.kind === 'cone' || o.kind === 'bin') { o.obj.material = o.kind === 'cone' ? coneMat : binMats[0]; o.obj.position.y = 0; }
}
function knockOver(o) {
  o.hit = true;
  o.obj.material = tippedMat[o.kind]; o.obj.position.y = Math.abs(o.obj.scale.x) / 2;
}
// Did this rider pass spot d (± r) since the last frame?
const passed = (rider, d, r = 0) => rider.prevD <= d + r && rider.d >= d - r;
const barrierAhead = (d, dist) => obstacles.some((o) => o.kind === 'barrier' && o.d > d && o.d - d < dist);
const blocked = (d, lane) => obstacles.some((o) => !o.hit && !PICKUP[o.kind] && o.lane === lane && o.kind !== 'barrier' && Math.abs(o.d - d) < 3);
// Pick a lane with nothing in the way over the next stretch (computer riders and the test autopilot)
function dodge(d, lane) {
  const clear = (l) => ![4, 8, 12].some((a) => blocked(d + a, l));
  if (clear(lane)) return lane;
  return [lane - 1, lane + 1].filter((l) => l >= -1 && l <= 1).find(clear) ?? lane;
}
// Is someone just ahead in this lane? You can't ride through them
// (someone wobbling from a bonk doesn't block: you ride on past them)
const riderAhead = (d, off, others) => others.find((o) => !(o.p.stun > 0) && o.d > d && o.d - d < 2.2 && Math.abs(o.off - off) < 1.1);

// The bike follows the route by itself; you pedal, brake and switch lanes
function rideLanes(p, dt, go, brake) {
  p.boost = Math.max(0, p.boost - dt);
  updateJump(p, dt);
  if (p.stun > 0) go = false; // still wobbling from a bonk or a crash
  p.prevD = p.d;
  const top = p.boost > 0 ? 16 : RIDE_SPEED;
  if (state === 'countdown') p.speed = 0;
  else if (brake) p.speed = Math.max(0, p.speed - 10 * dt);
  else if (go) p.speed = Math.min(Math.max(top, p.speed), p.speed + (p.boost > 0 ? 12 : 5) * dt);
  else p.speed = Math.max(0, p.speed - 3 * dt);
  if (p.speed > top) p.speed -= (p.speed - top) * damp(2, dt);
  const ahead = riderAhead(p.d, p.off, racers);
  if (ahead) { p.speed = Math.min(p.speed, ahead.p.speed); p.d = Math.min(p.d, ahead.d - 1.6); }
  p.d = Math.min(route.total, p.d + p.speed * dt);
  p.off += (p.lane * LANE - p.off) * damp(9, dt);
  const pos = lanePos(p.d, p.off);
  turnToward(p, pos.angle, 6, dt);
  p.x = pos.x; p.y = pos.y;
  p.walked += p.speed * dt;
}

// A crash: slow down, wobble, and the combo is gone
function crash(p, keep, stun, line, now) {
  p.speed *= keep; p.boost = 0; p.stun = Math.max(p.stun, stun);
  p.bubbleUntil = now + 1200; p.bubbleMap = line;
  if (p === player) breakCombo();
}
// ⚡ and 🎾 are first come, first served: whoever rides through one takes it, and it's gone
function takePickup(p, o, now) {
  o.hit = true; o.obj.visible = false;
  if (o.kind === 'boost') p.boost = 2.5; else p.balls = Math.min(BALL_MAX, p.balls + 3);
  p.bubbleUntil = now + 1200; p.bubbleMap = hitLine[o.kind];
  if (p !== player && Math.abs(o.d - player.d) < 40) ui.pop(`${p.name} grabbed the ${o.kind === 'boost' ? '⚡' : '🎾'}!`, true, true);
}
function hitObstacles(now) {
  const p = player;
  for (const o of obstacles) {
    if (o.hit || !passed(p, o.d, 0.6) || (o.kind !== 'barrier' && Math.abs(o.lane * LANE - p.off) > 0.9)) continue;
    o.hit = true;
    if (PICKUP[o.kind]) takePickup(p, o, now);
    else if (p.air > 0.35) { // sailed over it
      addPoints(o.kind === 'barrier' ? PTS.barrier : PTS.jump, o.kind === 'barrier' ? 'BIG JUMP!' : 'Nice jump!');
      p.bubbleUntil = now + 800; p.bubbleMap = say.hup;
    } else if (o.kind === 'barrier') crash(p, 0.25, 0.5, hitLine.barrier, now); // `hit` only means you're past it; it stays standing
    else {
      crash(p, o.kind === 'puddle' ? 0.65 : 0.4, o.kind === 'puddle' ? 0 : 0.3, hitLine[o.kind], now);
      if (o.kind !== 'puddle') knockOver(o);
    }
  }
  for (const o of obstacles) if (o.kind === 'boost' && o.obj.visible) o.obj.position.y = 0.3 + Math.sin(now / 200 + o.d) * 0.15;
  // Stars: low ones are grabbed riding by, high ones only in a jump
  for (const s of stars) {
    if (s.got) continue;
    s.obj.position.y = s.h + Math.sin(now / 180 + s.d) * 0.08;
    if (!passed(p, s.d, 0.7) || Math.abs(s.lane * LANE - p.off) > 1.0 || (s.high && p.air < 0.7)) continue;
    s.got = true; s.obj.visible = false;
    addPoints(PTS.star * (s.high ? 3 : 1), s.high ? '⭐ high star!' : '', !s.high);
  }
}

// Tennis balls bounce down their lane until they hit a rider, a cone or a bin, or run out of steam
function updateBalls(dt, now) {
  const riders = [player, ...racers].map((r) => ({ r, p: r.p || r })); // r: where on the road, p: the person
  let incoming = false;
  balls = balls.filter((b) => {
    b.prevD = b.d; b.d += b.v * dt; b.t += dt;
    const victim = riders.find(({ r, p }) => p !== b.owner && !(p.stun > 0) && Math.abs(r.d - b.d) < 0.75 && Math.abs(r.off - b.off) < 0.9 && p.air < 0.5);
    const lo = Math.min(b.prevD, b.d), hi = Math.max(b.prevD, b.d);
    const cone = !victim && obstacles.find((o) => !o.hit && (o.kind === 'cone' || o.kind === 'bin') && o.lane * LANE === b.off && o.d > lo && o.d <= hi);
    if (victim) {
      const p = victim.p;
      if (victim.r === player) crash(p, 0.5, 0.6, say.bonk, now); else crash(p, 0.35, 0.9, say.bonk, now); // a ball hurts you a little less
      if (victim.r !== player) { // a bonked rider wobbles out of the way, so the thrower isn't stuck behind them
        const free = [victim.r.lane - 1, victim.r.lane + 1].find((l) => l >= -1 && l <= 1 && !blocked(victim.r.d + 3, l));
        if (free !== undefined) victim.r.lane = free;
      }
      if (b.owner === player) addPoints(PTS.bonk, `BONK! ${p.name}`);
      else ui.pop(`🎾 ${b.owner.name} got you!`, false, true);
    } else if (cone) {
      knockOver(cone);
      if (b.owner === player) addPoints(PTS.smash, 'Smash!', true);
    }
    if (victim || cone || b.t > BALL_RANGE / 20 || b.d > route.total || b.d < 0) { worldGroup.remove(b.obj); return false; }
    // Computer riders sometimes see your ball coming and swerve or hop
    for (const r of racers) {
      if (b.owner === r.p || b.seen.has(r) || r.d - b.d > 14 || r.d < b.d || Math.abs(r.off - b.off) > 0.9) continue;
      b.seen.add(r);
      const roll = Math.random();
      if (roll < 0.3) { const free = [r.lane - 1, r.lane + 1].find((l) => l >= -1 && l <= 1 && !blocked(r.d + 4, l)); if (free !== undefined) r.lane = free; }
      else if (roll < 0.45) jump(r.p);
    }
    // Heading your way, from behind or rolling back from ahead?
    const gap = player.d - b.d, closing = gap > 0 ? b.v > player.speed : b.v < player.speed;
    if (b.owner !== player && closing && Math.abs(gap) < 22 && Math.abs(player.off - b.off) < 1.2) incoming = true;
    const { x, y } = lanePos(Math.max(0, Math.min(b.d, route.total)), b.off);
    b.obj.position.set(x, 0.12 + 0.8 * Math.abs(Math.sin(b.t * Math.PI * 2.6)), y);
    return true;
  });
  ui.warn(incoming);
}

function move(p, dt) {
  const step = p.speed * dt, inside = solid(p.x, p.y);
  const tryDir = (a, f) => {
    const nx = p.x + Math.cos(a) * step * f, ny = p.y + Math.sin(a) * step * f;
    if ((inside || !solid(nx, ny)) && inWorld(nx, ny)) { p.x = nx; p.y = ny; return true; }
    return false;
  };
  // Straight ahead, else glance off the wall at a growing angle, else stop
  if (!tryDir(p.heading, 1)) {
    const slid = [0.5, -0.5, 1.0, -1.0, 1.4, -1.4].some((a) => tryDir(p.heading + a, Math.cos(a)));
    p.speed *= slid ? 0.96 : 0;
  }
  p.walked += Math.abs(p.speed) * dt;
}

// The player
function drivePlayer(dt) {
  const p = player;
  if (state !== 'race' && state !== 'countdown' && state !== 'finished') return;
  let go = state === 'race' && (keys.KeyW || keys.ArrowUp || hold.active);
  let brake = state === 'race' && (keys.KeyS || keys.ArrowDown);
  // Test mode (link ending in #autopilot): pedal, dodge, jump and throw by itself, so the challenges can be checked
  if (autopilot() && state === 'race') {
    go = true; brake = false; p.lane = dodge(p.d, p.lane);
    if (barrierAhead(p.d, p.speed * 0.33) || blocked(p.d + 2.5, p.lane) || stars.some((s) => s.high && !s.got && s.lane === p.lane && s.d - p.d > 0 && s.d - p.d < p.speed * 0.33)) jump(p);
    if (racers.some((r) => r.d - p.d > 4 && r.d - p.d < 25 && Math.abs(r.off - p.lane * LANE) < 0.9)) playerThrow();
  }
  rideLanes(p, dt, go, brake);
}

const turnToward = (p, angle, rate, dt) => { p.heading += wrap(angle - p.heading) * damp(rate, dt); };
// Family on foot: July runs after you, the others cheer at the finish
function driveFamily(dt) {
  for (const p of people) {
    if (p === player || p.racing) continue;
    const dx = player.x - p.x, dy = player.y - p.y, dist = Math.hypot(dx, dy);
    if (p.dog) {
      if (state !== 'menu' && (julyFollows || dist < 5)) {
        julyFollows = true; // July trots after you once you have said hi
        turnToward(p, Math.atan2(dy, dx), 6, dt);
        p.speed = dist > 2.4 ? Math.min(player.riding ? 12 : 7, (dist - 2.4) * 3) : 0;
        move(p, dt);
        if (dist > 40) { p.x = player.x - Math.cos(player.heading) * 4; p.y = player.y - Math.sin(player.heading) * 4; }
      }
      continue;
    }
    if (p.cheering) { if (dist < 40) turnToward(p, Math.atan2(dy, dx), 3, dt); p.speed = 0; continue; }
    p.speed = 0;
  }
}

// Computer riders follow the route in their own lane, with a little catch-up so the race stays close
function driveRacers(dt, now) {
  if (state === 'podium') return; // standing on the podium
  for (const r of racers) {
    const p = r.p;
    updateJump(p, dt);
    r.prevD = r.d;
    if (state === 'race' || state === 'finished') {
      if (r.d >= route.total) {
        if (!r.done) { r.done = true; if (state === 'race') finishOrder.push(r); }
        p.speed = Math.max(0, p.speed - 6 * dt);
      } else {
        const gap = r.d - playerAlong;
        p.boost = Math.max(0, p.boost - dt);
        // Rubber band: the further behind you they are, the harder they push (and they ease off when far ahead)
        const band = 1 + Math.max(-0.1, Math.min(0.15, -gap / 150));
        const target = p.stun > 0 ? 0 : r.base * band * (p.boost > 0 ? 1.35 : 1) * (0.97 + 0.04 * Math.sin(elapsed * 0.6 + r.phase));
        p.speed += (target - p.speed) * damp(p.stun > 0 ? 3 : 1.2, dt);
        if (state === 'race' && elapsed > 4) {
          if (r.lastGap < 0 && gap >= 0 && p.lines.pass) { p.bubbleUntil = now + 2500; p.bubbleMap = p.lines.pass; } // overtaking you
          if (r.lastGap >= 0 && gap < 0) addPoints(PTS.pass, `Passed ${p.name}!`);
        }
        r.lastGap = gap;
        // Roadworks ahead: most of the time they hop it in time
        const bar = obstacles.find((o) => o.kind === 'barrier' && o.d > r.d && o.d - r.d < p.speed * 0.33);
        if (bar && !r.seen.has(bar)) { r.seen.add(bar); if (Math.random() < 0.8) jump(p); }
        // Got a ball and you're close? They move into your lane and throw: forward if you're ahead, back over the shoulder if you're behind
        const lead = player.d - r.d, ready = state === 'race' && p.balls > 0 && elapsed > r.nextThrow && p.stun <= 0;
        const inRange = (lead > 6 && lead < 30) || (lead < -6 && lead > -25);
        if (ready && inRange && r.lane !== player.lane && !blocked(r.d + 4, player.lane) && !blocked(r.d - 2, player.lane)) r.lane += Math.sign(player.lane - r.lane);
        if (ready && inRange && Math.abs(player.off - r.off) < 0.8) {
          p.balls--;
          throwBall(p, r, lead > 0 ? 15 : 14, lead < 0);
          r.nextThrow = elapsed + 10 + Math.random() * 6;
        }
        // They go for a ⚡ or 🎾 in the next lane too, so grab it before they do
        const want = obstacles.find((o) => PICKUP[o.kind] && !o.hit && !r.seen.has(o) && o.d - r.d > 3 && o.d - r.d < 15 && Math.abs(o.lane - r.lane) === 1);
        if (want) { r.seen.add(want); if (Math.random() < 0.6 && !blocked(want.d, want.lane)) r.lane = want.lane; }
        r.lane = dodge(r.d, r.lane);
        const others = [{ d: player.d, off: player.off, p: player }, ...racers.filter((o) => o !== r)];
        const ahead = riderAhead(r.d, r.off, others);
        if (ahead) {
          const free = [r.lane - 1, r.lane + 1].find((l) => l >= -1 && l <= 1 && !blocked(r.d + 4, l) && !riderAhead(r.d - 1, l * LANE, others));
          if (free !== undefined) r.lane = free; else p.speed = Math.min(p.speed, ahead.p.speed);
        }
      }
      r.d += p.speed * dt;
      for (const o of obstacles) {
        if (state !== 'race' || r.prevD >= o.d + 0.6 || r.d < o.d - 0.6) continue;
        const inLane = Math.abs(o.lane * LANE - r.off) < 1.0;
        if (PICKUP[o.kind]) { if (!o.hit && inLane) takePickup(p, o, now); continue; }
        if (r.prevD >= o.d || r.d < o.d || p.air >= 0.35) continue; // only at the moment they reach it, and not mid-jump
        if (o.kind === 'barrier') crash(p, 0.15, 0.7, hitLine.barrier, now);
        else if (inLane && !o.hit) { // they bump into things too
          crash(p, o.kind === 'puddle' ? 0.55 : 0.3, o.kind === 'puddle' ? 0 : 0.4, hitLine[o.kind], now);
          if (o.kind !== 'puddle') knockOver(o);
        }
      }
    }
    r.off += (r.lane * LANE - r.off) * damp(5, dt);
    const pos = lanePos(Math.min(r.d, route.total), r.off);
    p.x = pos.x; p.y = pos.y;
    turnToward(p, pos.angle, 5, dt);
    p.walked += p.speed * dt;
  }
}

function updateCamera(dt, now) {
  if (state === 'podium') {
    // Aimed low, so the podium sits in the top half of the screen, above the result card
    camTarget.set(podiumCam.x, 3.6, podiumCam.y);
    camera.position.lerp(camTarget, damp(2, dt));
    camLook.lerp(new THREE.Vector3(podiumLook.x, 0.2, podiumLook.y), damp(3, dt));
  } else if (state === 'menu' || state === 'loading') {
    camYaw += dt * 0.06;
    camTarget.set(startSpot.x - Math.cos(camYaw) * 40, 26, startSpot.y - Math.sin(camYaw) * 40); // above the rooftops
    camera.position.lerp(camTarget, damp(1.5, dt));
    camLook.lerp(new THREE.Vector3(startSpot.x, 2, startSpot.y), damp(2, dt));
  } else {
    // Look along the road ahead, not at every wobble of the bike (a spinning camera made players dizzy)
    const a = route.pointAt(Math.max(0, Math.min(playerAlong, route.total - 20))), b = route.pointAt(Math.min(route.total, playerAlong + 20)); // at the finish: the last 20 m
    camYaw += wrap(Math.atan2(b.y - a.y, b.x - a.x) - camYaw) * damp(1.2, dt);
    const dist = 12.5, height = 9; // close enough to see faces
    let d = dist, hgt = height;
    for (let t = 1.5; t <= dist + 1; t += 0.75) {
      if (solid(player.x - Math.cos(camYaw) * t, player.y - Math.sin(camYaw) * t)) {
        d = Math.max(2.5, t - 1.5);
        hgt = height + (dist - d) * 0.9;
        break;
      }
    }
    camTarget.set(player.x - Math.cos(camYaw) * d, hgt, player.y - Math.sin(camYaw) * d);
    camera.position.lerp(camTarget, damp(3, dt));
    camLook.lerp(new THREE.Vector3(player.x, 1.2, player.y), damp(4, dt));
  }
  camera.lookAt(camLook);
  camera.updateMatrixWorld();
  updateGround(camLook.x, camLook.z);
  clearLineOfSight();
  camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  camFwd.setFromMatrixColumn(camera.matrixWorld, 2).negate();
  const t = (now / 40000) % 1; // the plane glides over town every 40 seconds
  plane.position.set(-900 + t * 1800, 170 - t * 60, -300 + t * 120);
}

// Hide trees and lamps that stand between the camera and the player, so you never lose sight of yourself
function clearLineOfSight() {
  const cx = camera.position.x, cz = camera.position.z, dx = player.x - cx, dz = player.y - cz, len2 = dx * dx + dz * dz || 1;
  for (const s of tallProps) {
    const px = s.position.x - cx, pz = s.position.z - cz;
    const t = (px * dx + pz * dz) / len2;
    const blocking = state !== 'menu' && t > -0.15 && t < 1.05 && Math.hypot(px - t * dx, pz - t * dz) < Math.abs(s.scale.x) * 0.55 + 0.8;
    s.visible = !blocking;
  }
}

function updateRace(dt) {
  if (state !== 'race') return;
  elapsed += dt;
  if (elapsed >= limit) { elapsed = limit; timeUp(); return; }
  playerAlong = player.d;
  const now = performance.now();
  hitObstacles(now);
  updateBalls(dt, now);
  ui.score(trip.points + run.points, comboMult());
  const cp = checkpoints[cpIndex];
  if (player.d >= cp.d - (cp.finish ? 0.5 : 1)) {
    if (cp.ring) cp.ring.visible = false;
    cpIndex++;
    if (cpIndex >= checkpoints.length) { finishRace(); return; }
    if (checkpoints[cpIndex].ring) checkpoints[cpIndex].ring.visible = true;
  }
  const next = checkpoints[cpIndex];
  if (next.ring) next.ring.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.05);
  const place = 1 + racers.filter((r) => r.done || r.d > playerAlong).length;
  ui.raceStats(limit - elapsed, Math.max(0, route.total - player.d), cpIndex, checkpoints.length, place, racers.length + 1,
    trip.stages > 1 ? `Stage ${trip.stage + 1}/${trip.stages}` : '');
  ui.arrow(null);
}

function updateHints() {
  const playing = state === 'race' || state === 'countdown';
  ui.exitButton(playing, showMenu);
  ui.jumpButton(playing, () => jump(player));
  ui.throwButton(playing, player.balls, playerThrow);
  if (playing) {
    ui.hint(autopilot() ? '🤖 AUTOPILOT (test mode)'
      : touch ? 'Hold to pedal · swipe ← → lanes · tap JUMP or 🎾' : '↑ pedal · ← → lanes · Space jump · F throw 🎾 · ↓ brake');
  }
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  drivePlayer(dt);
  driveFamily(dt);
  driveRacers(dt, now);
  updateCamera(dt, now);
  updateRace(dt);
  updateHints();
  updateLeaves(dt, now);
  updateDucks(dt, now);
  updateWalkers(dt, now);
  updatePigeons(dt, now);
  updateLeafPiles();
  updateConfetti(dt, now);
  for (const p of people) {
    faceCamera(p);
    const moving = Math.min(1, Math.abs(p.speed) / 2);
    const bounce = p.cheering ? Math.abs(Math.sin(now / 170 + p.phase * 1.3)) * 0.35
      : p.riding ? Math.abs(Math.sin(p.walked * 1.2)) * 0.03 * moving
      : moving ? Math.abs(Math.sin(p.walked * 2.4)) * 0.07 * moving : Math.abs(Math.sin(now / 420 + p.phase)) * 0.02;
    p.sprite.position.set(p.x, bounce + p.air + p.lift, p.y);
    if (p.ride) { const tilt = p.stun > 0 ? Math.sin(now / 45) * 0.3 * Math.min(1, p.stun * 2) : 0; for (const v in p.ride) p.ride[v].rotation = tilt; } // wobble after a bonk
    p.shadow.position.set(p.x, 0.03 + p.lift, p.y);
    if (p.bubble) {
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      let show = null;
      if (p.bubbleUntil > now) show = p.bubbleMap;
      else if (p.cheering && d < 35 && state !== 'menu') show = p.lines.cheer;
      p.bubble.visible = !!show;
      if (show && p.bubble.material.map !== show) { p.bubble.material.map = show; p.bubble.material.needsUpdate = true; }
      p.bubble.position.set(p.x, p.h * COMIC_SCALE * (p.riding ? 1.08 : 1) + 0.25 + bounce + p.air + p.lift, p.y);
    }
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

ui.ready();
showMenu();
requestAnimationFrame(frame);

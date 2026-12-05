// Turns OSM building outlines into comic houses: a front-door floor, upper floors,
// pitched tile roofs with chimneys on houses, flat roofs on big buildings, and ink edges.
import * as THREE from 'three';
import { pointInPoly } from '../src/MapData.js';
import { BUILDING_FILLS } from '../src/config.js';
import { groundFloor, upperFloor, roofTiles } from './textures.js';

const FLOOR = 3;          // meters per storey
const OVERHANG = 0.4;
const ROOF_COLORS = ['#b5533c', '#8a4a36', '#5f6b73', '#a8643c'];
const FLAT_ROOFS = ['#8b8580', '#7a6f66', '#6f7a80'];

class Batch {
  constructor() { this.pos = []; this.norm = []; this.uv = []; }
  tri(a, b, c, ua, ub, uc, n) {
    this.pos.push(...a, ...b, ...c);
    this.uv.push(...ua, ...ub, ...uc);
    for (let k = 0; k < 3; k++) this.norm.push(...n);
  }
  quad(a, b, c, d, ua, ub, uc, ud, n) { this.tri(a, b, c, ua, ub, uc, n); this.tri(a, c, d, ua, uc, ud, n); }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return new THREE.Mesh(g, material);
  }
}

const faceNormal = (a, b, c) => {
  const n = new THREE.Vector3().crossVectors(new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), new THREE.Vector3(...c).sub(new THREE.Vector3(...a))).normalize();
  if (n.y < 0) n.negate();
  return [n.x, n.y, n.z];
};

// Smallest rectangle around the outline, aligned to one of its edges
function orientedBox(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of pts) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return null;
  // Ridge runs along the long side
  let { ux, uy, u0, u1, v0, v1 } = best;
  if (v1 - v0 > u1 - u0) { [ux, uy] = [-uy, ux]; [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; }
  const at = (u, v) => [u * ux - v * uy, u * uy + v * ux];
  return { at, u0, u1, v0, v1, area: best.area };
}

// inWorld(x, y) says whether a spot is inside the part of town being built; skip holds buildings to leave out
export function buildBuildings(map, inWorld, toonRamp, skip = new Set()) {
  const group = new THREE.Group();
  const edges = [];
  const walls = BUILDING_FILLS.map(() => ({ ground: new Batch(), upper: new Batch(), gable: new Batch() }));
  const roofs = ROOF_COLORS.map(() => new Batch());
  const flat = FLAT_ROOFS.map(() => new Batch());
  const chimneys = new Batch();
  let count = 0;

  for (const b of map.buildings) {
    if (skip.has(b) || !inWorld((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2)) continue;
    const p = b.p;
    const pts = [];
    for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
    if (pts.length > 2 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
    if (pts.length < 3) continue;
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; area += ax * by - bx * ay; }
    area = Math.abs(area) / 2;
    count++;

    const shed = area < 25;
    const box = !shed && area < 320 && pts.length <= 10 ? orientedBox(pts) : null;
    const pitched = box && box.area < area * 1.35 && box.v1 - box.v0 < 14;
    const h = shed ? 2.6 : pitched ? 2 * FLOOR : area < 1500 ? (b.i % 3 ? 3 : 4) * FLOOR : 2.5 * FLOOR;
    const w = walls[b.i % walls.length];

    // Walls: the first storey gets doors and flower boxes, higher storeys get windows
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      let nx = (bz - az) / len, nz = -(bx - ax) / len;
      if (pointInPoly((ax + bx) / 2 + nx * 0.2, (az + bz) / 2 + nz * 0.2, p)) { nx = -nx; nz = -nz; }
      const n = [nx, 0, nz], u0 = run / 8, u1 = (run + len) / 8;
      const g1 = Math.min(h, FLOOR);
      w.ground.quad([ax, 0, az], [bx, 0, bz], [bx, g1, bz], [ax, g1, az], [u0, 0], [u1, 0], [u1, g1 / FLOOR], [u0, g1 / FLOOR], n);
      if (h > FLOOR) w.upper.quad([ax, FLOOR, az], [bx, FLOOR, bz], [bx, h, bz], [ax, h, az], [u0, 0], [u1, 0], [u1, (h - FLOOR) / FLOOR], [u0, (h - FLOOR) / FLOOR], n);
      run += len;
      edges.push(ax, 0.05, az, bx, 0.05, bz);
      if (!pitched) edges.push(ax, h, az, bx, h, bz);
      const [px, pz] = pts[(i - 1 + pts.length) % pts.length];
      const turn = Math.abs(Math.atan2((ax - px) * (bz - az) - (az - pz) * (bx - ax), (ax - px) * (bx - ax) + (az - pz) * (bz - az)));
      if (turn > 0.35) edges.push(ax, 0, az, ax, h, az);
    }

    if (pitched) {
      const { at, u0, u1, v0, v1 } = box;
      const half = (v1 - v0) / 2, vm = (v0 + v1) / 2, ridgeH = h + Math.min(3.6, half * 0.95);
      const E = (u, v, y) => { const [x, z] = at(u, v); return [x, y, z]; };
      const roof = roofs[b.i % roofs.length];
      const ua = u0 - OVERHANG, ub = u1 + OVERHANG, va = v0 - OVERHANG, vb = v1 + OVERHANG;
      const eaveH = h - OVERHANG * ((ridgeH - h) / half);
      const slope = Math.hypot(half + OVERHANG, ridgeH - eaveH);
      const ru = (ub - ua) / 2;
      for (const [vEave] of [[va], [vb]]) {
        const a = E(ua, vEave, eaveH), bq = E(ub, vEave, eaveH), c = E(ub, vm, ridgeH), d = E(ua, vm, ridgeH);
        roof.quad(a, bq, c, d, [0, 0], [ru, 0], [ru, slope], [0, slope], faceNormal(a, bq, c));
        edges.push(...a, ...bq, ...a, ...d, ...bq, ...c);
      }
      edges.push(...E(ua, vm, ridgeH), ...E(ub, vm, ridgeH));
      // Gable triangles close the ends above the walls
      for (const u of [u0, u1]) {
        const a = E(u, v0, h), c = E(u, v1, h), top = E(u, vm, ridgeH);
        w.gable.tri(a, c, top, [0, 0], [1, 0], [0.5, 1], [0, 1, 0]);
        edges.push(...a, ...c);
      }
      if (b.i % 2 === 0) {
        const cu = u0 + (u1 - u0) * 0.72, cv = vm + half * 0.35, s = 0.35;
        const yb = h + (ridgeH - h) * (1 - 0.35) - 0.3, yt = ridgeH + 0.9;
        const corners = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([du, dv]) => at(cu + du, cv + dv));
        for (let k = 0; k < 4; k++) {
          const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
          const nx = (bz - az), nz = -(bx - ax), l = Math.hypot(nx, nz) || 1;
          chimneys.quad([ax, yb, az], [bx, yb, bz], [bx, yt, bz], [ax, yt, az], [0, 0], [1, 0], [1, 1], [0, 1], [nx / l, 0, nz / l]);
          edges.push(ax, yb, az, ax, yt, az, ax, yt, az, bx, yt, bz);
        }
      }
    } else {
      const roof = flat[b.i % flat.length];
      for (const tri of THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
        const [a, bq, c] = tri.map((k) => [pts[k][0], h, pts[k][1]]);
        roof.tri(a, bq, c, [a[0] / 4, a[2] / 4], [bq[0] / 4, bq[2] / 4], [c[0] / 4, c[2] / 4], [0, 1, 0]);
      }
    }
  }

  const toon = (opts) => new THREE.MeshToonMaterial({ gradientMap: toonRamp, side: THREE.DoubleSide, ...opts });
  walls.forEach((w, i) => {
    group.add(w.ground.mesh(toon({ map: groundFloor(BUILDING_FILLS[i], i) })));
    group.add(w.upper.mesh(toon({ map: upperFloor(BUILDING_FILLS[i]) })));
    group.add(w.gable.mesh(toon({ color: BUILDING_FILLS[i] })));
  });
  roofs.forEach((r, i) => group.add(r.mesh(toon({ map: roofTiles(ROOF_COLORS[i]) }))));
  flat.forEach((r, i) => group.add(r.mesh(toon({ color: FLAT_ROOFS[i] }))));
  group.add(chimneys.mesh(toon({ color: '#a8543c' })));
  return { group, edges, count };
}

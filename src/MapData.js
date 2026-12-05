// Decodes data/map.json and answers "what is under this point?" for the bike.
import { ROADS, AREAS, GROUND, CHUNK_M } from './config.js';

const CELL = 32;
const EMPTY = [];

export function decode(arr) {
  const f = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) f[i] = arr[i] / 10;
  return f;
}

function bbox(p, pad = 0) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i], y = p[i + 1];
    if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y;
  }
  return { minX: a - pad, minY: b - pad, maxX: c + pad, maxY: d + pad };
}

const inBox = (f, x, y) => x >= f.minX && x <= f.maxX && y >= f.minY && y <= f.maxY;

export function pointInPoly(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToPolyline2(x, y, p) {
  let best = Infinity;
  for (let i = 0; i < p.length - 2; i += 2) {
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay;
    const l = dx * dx + dy * dy;
    let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + t * dx - x, qy = ay + t * dy - y, d = qx * qx + qy * qy;
    if (d < best) best = d;
  }
  return best;
}

class Grid {
  constructor(cell) { this.cell = cell; this.cells = new Map(); }
  insert(item, b) {
    const c = this.cell;
    for (let gx = Math.floor(b.minX / c); gx <= Math.floor(b.maxX / c); gx++)
      for (let gy = Math.floor(b.minY / c); gy <= Math.floor(b.maxY / c); gy++) {
        const k = gx + ',' + gy;
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(item);
      }
  }
  at(x, y) { return this.cells.get(Math.floor(x / this.cell) + ',' + Math.floor(y / this.cell)) || EMPTY; }
  cell2(gx, gy) { return this.cells.get(gx + ',' + gy) || EMPTY; }
}

export class MapData {
  constructor(raw) {
    this.attribution = raw.attribution;
    this.roads = raw.roads.filter((r) => !r.t).map((r) => {
      const p = decode(r.p), hw = ROADS[r.c].hw;
      return { cls: r.c, hw, bridge: !!r.b, p, ...bbox(p, hw) };
    });
    // Big areas first, so small parks and ponds draw on top of them
    this.areas = raw.areas.map((a) => { const p = decode(a.p); return { kind: a.k, p, ...bbox(p) }; })
      .map((a) => ({ ...a, size: (a.maxX - a.minX) * (a.maxY - a.minY) }))
      .sort((a, b) => b.size - a.size);
    this.buildings = raw.buildings.map((b, i) => { const p = decode(b); return { p, i, ...bbox(p) }; });
    this.waterways = raw.waterways.map((w) => { const p = decode(w.p); return { hw: w.w, p, ...bbox(p, w.w) }; });
    this.rails = raw.rails.map((r) => { const p = decode(r); return { p, ...bbox(p, 1) }; });
    const t = decode(raw.trees);
    this.trees = [];
    for (let i = 0; i < t.length; i += 2) {
      const r = 2.2 + ((i * 7919) % 10) / 6;
      this.trees.push({ x: t[i], y: t[i + 1], r, minX: t[i] - r, minY: t[i + 1] - r, maxX: t[i] + r, maxY: t[i + 1] + r });
    }

    this.roadGrid = new Grid(CELL);
    for (const r of this.roads) this.roadGrid.insert(r, r);
    this.areaGrid = new Grid(CELL);
    for (const a of this.areas) this.areaGrid.insert(a, a);
    for (const w of this.waterways) this.areaGrid.insert({ kind: 'water', line: true, ...w, size: 0 }, w);
    this.buildingGrid = new Grid(CELL);
    for (const b of this.buildings) this.buildingGrid.insert(b, b);

    // Per-chunk draw lists
    this.chunkGrid = new Grid(CHUNK_M);
    const add = (layer, list) => { for (const f of list) this.chunkGrid.insert({ layer, f }, f); };
    add('area', this.areas); add('waterway', this.waterways); add('rail', this.rails);
    add('road', this.roads); add('building', this.buildings); add('tree', this.trees);
  }

  chunkFeatures(gx, gy) {
    const out = { area: [], waterway: [], rail: [], road: [], building: [], tree: [] };
    for (const { layer, f } of this.chunkGrid.cell2(gx, gy)) out[layer].push(f);
    return out;
  }

  buildingAt(x, y) {
    for (const b of this.buildingGrid.at(x, y)) if (inBox(b, x, y) && pointInPoly(x, y, b.p)) return b;
    return null;
  }

  surfaceAt(x, y) {
    let best = null;
    for (const r of this.roadGrid.at(x, y)) {
      if (!inBox(r, x, y)) continue;
      const speed = ROADS[r.cls].speed;
      if (best && speed <= best.speed) continue;
      if (distToPolyline2(x, y, r.p) <= r.hw * r.hw) best = { kind: r.cls, speed };
    }
    if (best) return best;
    if (this.buildingAt(x, y)) return { kind: 'building', speed: 0 };
    let area = null;
    for (const a of this.areaGrid.at(x, y)) {
      if (!inBox(a, x, y)) continue;
      const hit = a.line ? distToPolyline2(x, y, a.p) <= a.hw * a.hw : pointInPoly(x, y, a.p);
      if (!hit) continue;
      if (a.kind === 'water') return { kind: 'water', speed: AREAS.water.speed };
      if (!area || a.size < area.size) area = a;
    }
    return area ? { kind: area.kind, speed: AREAS[area.kind].speed } : { kind: 'ground', speed: GROUND.speed };
  }
}

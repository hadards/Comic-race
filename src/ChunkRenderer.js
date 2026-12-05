// Draws the map as comic-style 128 m tiles on demand, and frees tiles that scroll far away.
import { PPM, CHUNK_M, INK, ROADS, ROAD_ORDER, AREAS, GROUND, BUILDING_FILLS } from './config.js';

const SIZE = CHUNK_M * PPM;
const MAX_NEW_PER_FRAME = 2;
let uid = 0;

function trace(ctx, p, close) {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  if (close) ctx.closePath();
}

export class ChunkRenderer {
  constructor(scene, map, routePath) {
    this.scene = scene;
    this.map = map;
    this.route = routePath;
    this.live = new Map(); // "gx,gy" -> { img, key }
  }

  // view rect in meters; force = draw everything needed right now (used at start)
  update(x0, y0, x1, y1, force = false) {
    const pad = 32;
    const gx0 = Math.floor((x0 - pad) / CHUNK_M), gx1 = Math.floor((x1 + pad) / CHUNK_M);
    const gy0 = Math.floor((y0 - pad) / CHUNK_M), gy1 = Math.floor((y1 + pad) / CHUNK_M);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const missing = [];
    for (let gx = gx0; gx <= gx1; gx++)
      for (let gy = gy0; gy <= gy1; gy++)
        if (!this.live.has(gx + ',' + gy)) missing.push([gx, gy, Math.hypot((gx + 0.5) * CHUNK_M - cx, (gy + 0.5) * CHUNK_M - cy)]);
    missing.sort((a, b) => a[2] - b[2]);
    for (const [gx, gy] of missing.slice(0, force ? missing.length : MAX_NEW_PER_FRAME)) this.create(gx, gy);

    for (const [k, c] of this.live) {
      const [gx, gy] = k.split(',').map(Number);
      if (gx < gx0 - 1 || gx > gx1 + 1 || gy < gy0 - 1 || gy > gy1 + 1) {
        c.img.destroy();
        this.scene.textures.remove(c.key);
        this.live.delete(k);
      }
    }
  }

  destroy() {
    for (const c of this.live.values()) { c.img.destroy(); this.scene.textures.remove(c.key); }
    this.live.clear();
  }

  create(gx, gy) {
    const key = `chunk_${gx}_${gy}_${uid++}`;
    const tex = this.scene.textures.createCanvas(key, SIZE, SIZE);
    drawChunk(tex.getContext(), this.map, gx, gy, { route: this.route });
    tex.refresh();
    // A 2px overlap hides hairline seams between tiles when the camera zooms
    const img = this.scene.add.image(gx * SIZE, gy * SIZE, key).setOrigin(0).setDepth(0).setScale((SIZE + 2) / SIZE);
    this.live.set(gx + ',' + gy, { img, key });
  }
}

// Hand-drawn surface patterns for close-up views: brick pavers, grassy tufts, speckled asphalt.
// Source tiles are drawn once; each tile is `meters` wide in the world.
const PATTERN_TILES = {};
function patternTile(key, size, draw) {
  if (!PATTERN_TILES[key]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    let seed = key.length * 977 + 13;
    draw(c.getContext('2d'), size, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    PATTERN_TILES[key] = c;
  }
  return PATTERN_TILES[key];
}
function pattern(ctx, tile, meters) {
  const p = ctx.createPattern(tile, 'repeat');
  p.setTransform(new DOMMatrix().scale(meters / tile.width));
  return p;
}
const pavers = (base, line) => patternTile('pavers' + base, 96, (g, n, rnd) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  const rows = 6, bh = n / rows, bw = n / 3;
  for (let r = 0; r < rows; r++)
    for (let k = -1; k < 4; k++) {
      const x = k * bw + (r % 2 ? bw / 2 : 0);
      g.fillStyle = `rgba(120,90,60,${0.03 + rnd() * 0.07})`;
      g.fillRect(x + 1, r * bh + 1, bw - 2, bh - 2);
      g.strokeStyle = line; g.lineWidth = 1.5; g.strokeRect(x, r * bh, bw, bh);
    }
});
const grass = (base) => patternTile('grass' + base, 160, (g, n, rnd) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  g.strokeStyle = 'rgba(60,120,45,0.55)'; g.lineWidth = 2; g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = rnd() * n, y = rnd() * n;
    g.beginPath(); g.moveTo(x - 3, y - 5); g.lineTo(x, y); g.lineTo(x + 3, y - 6); g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const x = rnd() * n, y = rnd() * n;
    g.fillStyle = rnd() < 0.5 ? '#ffffff' : '#ffd84a';
    for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.26) * 2.6, y + Math.sin(a * 1.26) * 2.6, 1.8, 0, 7); g.fill(); }
    g.fillStyle = '#e8923a'; g.beginPath(); g.arc(x, y, 1.4, 0, 7); g.fill();
  }
});
const asphalt = (base) => patternTile('asphalt' + base, 64, (g, n, rnd) => {
  g.fillStyle = base; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
    g.fillRect(rnd() * n, rnd() * n, 1.5, 1.5);
  }
});

// Walk along a road polyline and call fn(x, y, angle) every `every` meters, starting `first` meters in
function along(p, every, first, fn) {
  let next = first, at = 0;
  for (let i = 0; i < p.length - 2; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], len = Math.hypot(dx, dy);
    for (; next < at + len; next += every) { const t = (next - at) / len; fn(p[i] + dx * t, p[i + 1] + dy * t, Math.atan2(dy, dx)); }
    at += len;
  }
}
// A painted white bicycle, as on Dutch bike paths (in meters, pointing along +x)
function paintedBike(ctx, x, y, a) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 0.12;
  for (const wx of [-0.55, 0.55]) { ctx.beginPath(); ctx.arc(wx, 0, 0.36, 0, Math.PI * 2); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(-0.55, 0); ctx.lineTo(-0.15, 0); ctx.lineTo(0.3, -0.38); ctx.lineTo(-0.3, -0.38); ctx.lineTo(-0.55, 0);
  ctx.moveTo(-0.15, 0); ctx.lineTo(-0.35, -0.5); ctx.moveTo(0.3, -0.38); ctx.lineTo(0.55, 0); ctx.moveTo(0.3, -0.38); ctx.lineTo(0.38, -0.6);
  ctx.stroke();
  ctx.restore();
}
// Close-up street details: bikes painted on the bike paths, and fallen autumn leaves (not on the water)
function streetDetails(ctx, map, roads, gx, gy) {
  for (const r of roads) {
    if (r.cls === 'cycleway') along(r.p, 32, 12, (x, y, a) => paintedBike(ctx, x, y, a));
  }
  let seed = ((gx * 73856093) ^ (gy * 19349663)) & 0x7fffffff || 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const colors = ['#d9822b', '#c9442a', '#e0b12e', '#b8652a', '#8a5a2a'];
  for (let i = 0; i < 900; i++) {
    const k = Math.floor(rnd() * colors.length);
    const x = gx * CHUNK_M + rnd() * CHUNK_M, y = gy * CHUNK_M + rnd() * CHUNK_M, a = rnd() * 6.3, s = 0.12 + rnd() * 0.12;
    if (map.surfaceAt(x, y).kind === 'water') continue;
    ctx.fillStyle = colors[k];
    ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.55, a, 0, Math.PI * 2); ctx.fill();
  }
}

// Draws one 128 m tile in meters. Options: route (path to draw), ppm (pixels per meter),
// buildings/trees (false for a ground-only tile, as the 3D view uses), detail (surface patterns)
export function drawChunk(ctx, map, gx, gy, opts = {}) {
  const { route = null, ppm = PPM, buildings = true, trees = true, detail = false } = opts;
  const size = CHUNK_M * ppm;
  const f = map.chunkFeatures(gx, gy);
  // From here on, draw in meters
  ctx.setTransform(ppm, 0, 0, ppm, -gx * size, -gy * size);
  ctx.fillStyle = detail ? pattern(ctx, pavers('#ece0c4', 'rgba(150,125,95,0.55)'), 1.8) : GROUND.fill;
  ctx.fillRect(gx * CHUNK_M, gy * CHUNK_M, CHUNK_M, CHUNK_M);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const areaFill = (kind) => (detail && kind !== 'farmland' ? pattern(ctx, grass(AREAS[kind].fill), 5) : AREAS[kind].fill);
  const roadFill = (cls) => {
    if (!detail) return ROADS[cls].fill;
    if (cls === 'path') return pattern(ctx, pavers('#f1e4c6', 'rgba(170,140,100,0.5)'), 1.2);
    if (cls === 'track') return ROADS.track.fill;
    return pattern(ctx, asphalt(ROADS[cls].fill), 2);
  };

  for (const a of f.area) {
    if (a.kind === 'water') continue;
    trace(ctx, a.p, true);
    ctx.fillStyle = areaFill(a.kind);
    ctx.fill();
    ctx.strokeStyle = 'rgba(43,33,24,0.3)';
    ctx.lineWidth = 0.25;
    ctx.stroke();
  }
  for (const a of f.area) {
    if (a.kind !== 'water') continue;
    trace(ctx, a.p, true);
    ctx.fillStyle = AREAS.water.fill;
    ctx.fill();
    ctx.strokeStyle = AREAS.water.edge;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  for (const w of f.waterway) {
    trace(ctx, w.p);
    ctx.strokeStyle = AREAS.water.edge;
    ctx.lineWidth = w.hw * 2 + 0.6;
    ctx.stroke();
    ctx.strokeStyle = AREAS.water.fill;
    ctx.lineWidth = w.hw * 2;
    ctx.stroke();
  }
  for (const r of f.rail) {
    trace(ctx, r.p);
    ctx.strokeStyle = '#6b6258';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([1.2, 1.2]);
    ctx.strokeStyle = '#e8dfcc';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Roads: ink casing first, then fills in order; bridges go on top of everything
  const ordered = [...f.road].sort((a, b) => (a.bridge - b.bridge) || ROAD_ORDER.indexOf(a.cls) - ROAD_ORDER.indexOf(b.cls));
  const drawRoads = (list) => {
    for (const r of list) {
      trace(ctx, r.p);
      ctx.strokeStyle = INK;
      ctx.lineWidth = r.hw * 2 + 0.7;
      ctx.stroke();
    }
    for (const r of list) {
      trace(ctx, r.p);
      ctx.strokeStyle = roadFill(r.cls);
      ctx.lineWidth = r.hw * 2;
      ctx.stroke();
      if (r.cls === 'major') {
        ctx.setLineDash([2.5, 2.5]);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 0.25;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  };
  drawRoads(ordered.filter((r) => !r.bridge));
  drawRoads(ordered.filter((r) => r.bridge));
  if (detail) streetDetails(ctx, map, ordered, gx, gy);

  // Buildings with a small offset shadow for a comic pop
  for (const b of buildings ? f.building : []) {
    ctx.save();
    ctx.translate(0.7, 0.7);
    trace(ctx, b.p, true);
    ctx.fillStyle = 'rgba(43,33,24,0.22)';
    ctx.fill();
    ctx.restore();
    trace(ctx, b.p, true);
    ctx.fillStyle = BUILDING_FILLS[b.i % BUILDING_FILLS.length];
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  for (const t of trees ? f.tree : []) {
    ctx.beginPath();
    ctx.arc(t.x + 0.6, t.y + 0.6, t.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(43,33,24,0.2)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fillStyle = '#4f9a3f';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = '#79c25f';
    ctx.fill();
  }

  // Route guide: dashed yellow line with an ink edge
  if (route) {
    trace(ctx, route);
    ctx.setLineDash([3, 2.5]);
    ctx.strokeStyle = 'rgba(43,33,24,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Downloads real streets from OpenStreetMap and writes the game's map data.
//   node tools/build-map.mjs
// Output: data/map.json (roads, buildings, water, green, trees) and data/routes.json.
// Coordinates are local meters around the start point (x = east, y = south), stored as decimeters.

import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const UA = 'ComicRace/0.1 (family hobby game)';
const CACHE = new URL('../tools/.cache/', import.meta.url);
const OUT = new URL('../data/', import.meta.url);

// Map coordinates are meters around this point (a shopping square, the middle of the start neighbourhoods)
const ORIGIN = { lat: 51.443, lon: 5.4094 };
// Every route starts somewhere else: a street or a bike path in a different neighbourhood
const DESTINATIONS = [
  { id: 'nettorama', name: 'Nettorama & Action', area: 'De Hurk', emoji: '🛒', lat: 51.4362, lon: 5.4299, from: { name: 'Grasrijk', lat: 51.435027, lon: 5.416138 } }, // bike path
  { id: 'evoluon', name: 'Evoluon', area: 'Strijp', emoji: '🛸', lat: 51.4435108, lon: 5.4468599, from: { name: 'Zandrijk', lat: 51.446129, lon: 5.406666 } }, // street
  { id: 'burgerking', name: 'Burger King', area: 'City Centre', emoji: '🍔', lat: 51.4407499, lon: 5.4779012, from: { name: 'Meerrijk', lat: 51.438969, lon: 5.407037 } }, // bike path
  { id: 'kfc', name: 'KFC WoensXL', area: 'Woensel', emoji: '🍗', lat: 51.4696364, lon: 5.4746466, from: { name: 'Bosrijk', lat: 51.445998, lon: 5.412366 } }, // road
  { id: 'psv', name: 'PSV Stadium', area: 'Strijp', emoji: '⚽', lat: 51.4417077, lon: 5.4674257, from: { name: 'Sliffert', lat: 51.435176, lon: 5.422201 } }, // bike path
  { id: 'ah', name: 'Albert Heijn', area: 'Strijp', emoji: '🧺', lat: 51.4429946, lon: 5.4093935, from: { name: 'Park Meerland', lat: 51.440203, lon: 5.400385 } }, // street
];
const CORRIDOR_M = 160; // how much of the map to keep on each side of a route
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://lz4.overpass-api.de/api/interpreter', 'https://z.overpass-api.de/api/interpreter'];

// ---------- projection ----------
const LAT0 = ORIGIN.lat, LON0 = ORIGIN.lon;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KY = 110574;
const proj = (lat, lon) => [(lon - LON0) * KX, (LAT0 - lat) * KY];

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(name, fn) {
  const file = new URL(name, CACHE);
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
  const data = await fn();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, JSON.stringify(data));
  return data;
}

async function overpass(query) {
  let wait = 5000;
  for (let attempt = 0; attempt < 30; attempt++) {
    const url = OVERPASS[attempt % OVERPASS.length];
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query) });
      const text = await res.text();
      if (res.ok && text.startsWith('{')) return JSON.parse(text);
      console.log(`  overpass busy (${res.status}), retrying in ${wait / 1000}s`);
    } catch (e) {
      console.log(`  overpass error (${e.message}), retrying in ${wait / 1000}s`);
    }
    await sleep(wait);
    wait = Math.min(wait * 2, 60000);
  }
  throw new Error('Overpass failed after retries');
}

async function bikeRoute(a, b) {
  const url = `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const json = await res.json();
  if (json.code !== 'Ok') throw new Error('routing failed: ' + json.code);
  return json.routes[0];
}

// Douglas-Peucker on [[x,y],...]
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s], [bx, by] = pts[e];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1e-9;
    let best = -1, bestD = tol * tol;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const qx = ax + t * dx - px, qy = ay + t * dy - py, d = qx * qx + qy * qy;
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([s, best], [best, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const dm = (pts) => pts.flatMap(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);

function resampleLatLon(coords, stepM) {
  // coords: [[lon,lat],...] -> every ~stepM meters, for the Overpass "around" line
  const out = [coords[0]];
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    const [ax, ay] = proj(coords[i - 1][1], coords[i - 1][0]);
    const [bx, by] = proj(coords[i][1], coords[i][0]);
    acc += Math.hypot(bx - ax, by - ay);
    if (acc >= stepM) { out.push(coords[i]); acc = 0; }
  }
  out.push(coords[coords.length - 1]);
  return out;
}

// ---------- classification ----------
function roadClass(t) {
  const h = t.highway;
  if (!h || t.area === 'yes') return null;
  if (/^(motorway|trunk|primary|secondary)(_link)?$/.test(h)) return 'major';
  if (/^(tertiary|tertiary_link|unclassified|residential|living_street|road|busway)$/.test(h)) return 'minor';
  if (h === 'service') return 'service';
  if (h === 'cycleway' || (h === 'path' && (t.bicycle === 'designated' || t.bicycle === 'yes'))) return 'cycleway';
  if (/^(footway|path|pedestrian|steps|bridleway)$/.test(h)) return 'path';
  if (h === 'track') return 'track';
  return null;
}

function areaKind(t) {
  if (t.natural === 'water' || t.waterway === 'riverbank' || /^(reservoir|basin)$/.test(t.landuse)) return 'water';
  if (t.landuse === 'forest' || t.natural === 'wood') return 'forest';
  if (/^(pitch|playground)$/.test(t.leisure)) return 'pitch';
  if (t.landuse === 'farmland') return 'farmland';
  if (/^(grass|meadow|recreation_ground|village_green|orchard|allotments|cemetery)$/.test(t.landuse) ||
      /^(park|garden|golf_course)$/.test(t.leisure) || /^(grassland|scrub|wetland)$/.test(t.natural)) return 'green';
  return null;
}

const WATERWAY_HW = { river: 6, canal: 4, stream: 1.5, ditch: 0.8, drain: 0.8 };

// ---------- main ----------
const elements = new Map();
const routes = [];

for (const d of DESTINATIONS) {
  console.log(`Route: ${d.from.name} -> ${d.name}`);
  const from = `${d.from.lat.toFixed(4)}_${d.from.lon.toFixed(4)}`; // caches belong to one start point
  const r = await cached(`route-${d.id}-${from}.json`, () => bikeRoute(d.from, d));
  const coords = r.geometry.coordinates;
  const path = simplify(coords.map(([lon, lat]) => proj(lat, lon)), 1.0);
  routes.push({ id: d.id, name: d.name, area: d.area, emoji: d.emoji, from: d.from.name, length: Math.round(r.distance), path: dm(path) });

  const line = resampleLatLon(coords, 40).map(([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`).join(',');
  const A = `around:${CORRIDOR_M},${line}`;
  const q = `[out:json][timeout:180];
(
  way(${A})[highway];
  way(${A})[building];
  way(${A})[natural~"^(water|wood|scrub|grassland|wetland)$"];
  way(${A})[landuse~"^(grass|meadow|forest|farmland|recreation_ground|village_green|orchard|allotments|cemetery|reservoir|basin)$"];
  way(${A})[leisure~"^(park|pitch|playground|garden|golf_course)$"];
  way(${A})[waterway];
  way(${A})[railway~"^(rail|light_rail|tram)$"];
  rel(${A})[natural~"^(water|wood)$"];
  rel(${A})[landuse~"^(grass|meadow|forest|farmland)$"];
  rel(${A})[leisure=park];
  node(around:80,${line})[natural=tree];
);
out geom;`;
  const data = await cached(`osm-${d.id}-${from}.json`, () => overpass(q));
  for (const e of data.elements) elements.set(e.type + e.id, e);
  console.log(`  ${(r.distance / 1000).toFixed(1)} km, ${data.elements.length} map elements`);
}

const roads = [], areas = [], buildings = [], waterways = [], rails = [], trees = [];
const wayPts = (geom) => geom.map((g) => proj(g.lat, g.lon));

for (const e of elements.values()) {
  const t = e.tags || {};
  if (e.type === 'node') { if (t.natural === 'tree') trees.push(...dm([proj(e.lat, e.lon)])); continue; }
  if (e.type === 'relation') {
    const kind = areaKind(t);
    if (!kind) continue;
    for (const m of e.members || []) if (m.role === 'outer' && m.geometry) areas.push({ k: kind, p: dm(simplify(wayPts(m.geometry), 0.5)) });
    continue;
  }
  if (!e.geometry) continue;
  const pts = wayPts(e.geometry);
  const cls = roadClass(t);
  if (cls) { roads.push({ c: cls, b: t.bridge && t.bridge !== 'no' ? 1 : 0, t: t.tunnel && t.tunnel !== 'no' ? 1 : 0, p: dm(simplify(pts, 0.3)) }); continue; }
  if (t.building && t.building !== 'no') { buildings.push(dm(simplify(pts, 0.3))); continue; }
  const kind = areaKind(t);
  if (kind) { areas.push({ k: kind, p: dm(simplify(pts, 0.5)) }); continue; }
  if (WATERWAY_HW[t.waterway] && t.tunnel !== 'culvert') { waterways.push({ w: WATERWAY_HW[t.waterway], p: dm(simplify(pts, 0.5)) }); continue; }
  if (t.railway) rails.push(dm(simplify(pts, 0.5)));
}

await mkdir(OUT, { recursive: true });
const map = { origin: { lat: LAT0, lon: LON0 }, attribution: '© OpenStreetMap contributors (ODbL)', roads, areas, buildings, waterways, rails, trees };
await writeFile(new URL('map.json', OUT), JSON.stringify(map));
await writeFile(new URL('routes.json', OUT), JSON.stringify({ routes }));
console.log(`\nWrote data/map.json: ${roads.length} roads, ${buildings.length} buildings, ${areas.length} areas, ${waterways.length} waterways, ${rails.length} rails, ${trees.length / 2} trees`);

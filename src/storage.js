// Per-device conveniences (best times, last rider). Everything still works if storage is blocked.
const KEY = 'mbr.v1';

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode etc. */ }
}

export function getBest(routeId) { return load().best?.[routeId] ?? null; }

// Returns true when this is a new record
export function submitTime(routeId, t) {
  const data = load();
  data.best = data.best || {};
  if (data.best[routeId] != null && data.best[routeId] <= t) return false;
  data.best[routeId] = t;
  save(data);
  return true;
}

export function getRider() { return load().rider || 'hadar'; }
export function setRider(id) { const d = load(); d.rider = id; save(d); }

export function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export const fmtKm = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

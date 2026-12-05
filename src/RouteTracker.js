// Destinations often sit inside a shop or school building. Returns the route cut off where it
// last runs clear of buildings, so the finish line sits at the entrance.
export function trimToEntrance(map, path) {
  const full = new RouteTracker(path);
  const blocked = (d) => {
    const { x, y } = full.pointAt(d);
    return [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dy]) => map.buildingAt(x + dx, y + dy));
  };
  let end = full.total;
  while (end > 50 && blocked(end)) end -= 2;
  return end < full.total ? full.slice(end) : path;
}

// Follows the player's progress along a route polyline (meters).
export class RouteTracker {
  constructor(p) {
    this.p = p;
    this.n = p.length / 2;
    this.cum = new Float32Array(this.n);
    for (let i = 1; i < this.n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    this.total = this.cum[this.n - 1];
    this.hint = 0;
  }

  pointAt(d) {
    const { p, cum } = this;
    let lo = 1, hi = this.n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
    const a = lo - 1;
    const t = Math.min(1, Math.max(0, (d - cum[a]) / (cum[lo] - cum[a] || 1)));
    const ax = p[2 * a], ay = p[2 * a + 1], bx = p[2 * lo], by = p[2 * lo + 1];
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, angle: Math.atan2(by - ay, bx - ax) };
  }

  // The route cut off at distance d
  slice(d) {
    const pts = [];
    for (let i = 0; i < this.n && this.cum[i] < d; i++) pts.push(this.p[2 * i], this.p[2 * i + 1]);
    const end = this.pointAt(d);
    pts.push(end.x, end.y);
    return new Float32Array(pts);
  }

  // The part of the route between distances d0 and d1
  between(d0, d1) {
    const start = this.pointAt(d0), pts = [start.x, start.y];
    for (let i = 0; i < this.n; i++) if (this.cum[i] > d0 && this.cum[i] < d1) pts.push(this.p[2 * i], this.p[2 * i + 1]);
    const end = this.pointAt(d1);
    pts.push(end.x, end.y);
    return new Float32Array(pts);
  }

  // Nearest point on the route, searching around the last known segment first
  project(x, y) {
    let r = this.search(x, y, Math.max(0, this.hint - 40), Math.min(this.n - 2, this.hint + 80));
    if (r.dist > 80) r = this.search(x, y, 0, this.n - 2);
    this.hint = r.seg;
    return r;
  }

  search(x, y, lo, hi) {
    const { p, cum } = this;
    let best = { seg: lo, along: cum[lo], dist: Infinity };
    for (let i = lo; i <= hi; i++) {
      const ax = p[2 * i], ay = p[2 * i + 1], dx = p[2 * i + 2] - ax, dy = p[2 * i + 3] - ay;
      const l = dx * dx + dy * dy;
      let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < best.dist) best = { seg: i, along: cum[i] + t * Math.sqrt(l), dist: d };
    }
    return best;
  }
}

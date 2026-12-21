// Piece catalogue and track geometry.
//
// Every piece is described in its own local coordinates. A track piece is a set
// of paths; each path starts at a pose (x0, y0, heading h0), has a constant
// curvature k (0 = straight, +1/R = turns right on screen, -1/R = turns left)
// and a length. Connectors are derived from the path ends.

export const W = 40;            // track width
export const GROOVE = 9.5;      // groove offset either side of the centre line
export const LONG = 160;        // long straight
export const SHORT = 80;        // short straight
export const R = 200;           // curve radius (8 curves make a circle)
export const MAX_LEVEL = 2;     // how many storeys high track can climb
const ARC_LEN = R * Math.PI / 4;
const STEP = 8;                 // sampling distance for drawing and hit tests

const line = (a, b, x0, y0, h0, len) => ({ a, b, x0, y0, h0, k: 0, len });
const arc = (a, b, x0, y0, h0, turn) => ({ a, b, x0, y0, h0, k: turn / R, len: ARC_LEN });

/** Pose {x, y, h} at distance t along a path, in piece-local coordinates. */
export function pathPose(p, t) {
  if (p.k === 0) {
    return { x: p.x0 + t * Math.cos(p.h0), y: p.y0 + t * Math.sin(p.h0), h: p.h0 };
  }
  const h = p.h0 + p.k * t;
  return {
    x: p.x0 + (Math.sin(h) - Math.sin(p.h0)) / p.k,
    y: p.y0 - (Math.cos(h) - Math.cos(p.h0)) / p.k,
    h,
  };
}

function sample(p, offset) {
  const n = Math.max(1, Math.ceil(p.len / STEP));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const q = pathPose(p, (p.len * i) / n);
    pts.push([q.x - Math.sin(q.h) * offset, q.y + Math.cos(q.h) * offset]);
  }
  return pts;
}

function track(paths, extra = {}) {
  const conns = [];
  for (const p of paths) {
    const s = pathPose(p, 0);
    const e = pathPose(p, p.len);
    if (!conns[p.a]) conns[p.a] = { x: s.x, y: s.y, a: s.h + Math.PI };
    if (!conns[p.b]) conns[p.b] = { x: e.x, y: e.y, a: e.h };
    p.mid = sample(p, 0);
    p.left = sample(p, -GROOVE);
    p.right = sample(p, GROOVE);
  }
  const all = paths.flatMap((p) => p.mid);
  const xs = all.map((q) => q[0]);
  const ys = all.map((q) => q[1]);
  const box = {
    x0: Math.min(...xs) - W / 2, y0: Math.min(...ys) - W / 2,
    x1: Math.max(...xs) + W / 2, y1: Math.max(...ys) + W / 2,
  };
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const radius = Math.max(...all.map((q) => Math.hypot(q[0] - cx, q[1] - cy))) + W / 2;
  return { track: true, paths, conns, box, cx, cy, radius, ...extra };
}

function decor(radius, extra = {}) {
  return {
    track: false, paths: [], conns: [], cx: 0, cy: 0, radius,
    box: { x0: -radius, y0: -radius, x1: radius, y1: radius }, ...extra,
  };
}

export const TYPES = {
  straight: track([line(0, 1, 0, 0, 0, LONG)], { label: 'Long straight' }),
  short: track([line(0, 1, 0, 0, 0, SHORT)], { label: 'Short straight' }),
  curveL: track([arc(0, 1, 0, 0, 0, -1)], { label: 'Curve left' }),
  curveR: track([arc(0, 1, 0, 0, 0, 1)], { label: 'Curve right' }),
  switchL: track([line(0, 1, 0, 0, 0, LONG), arc(0, 2, 0, 0, 0, -1)], { sw: true, label: 'Switch left' }),
  switchR: track([line(0, 1, 0, 0, 0, LONG), arc(0, 2, 0, 0, 0, 1)], { sw: true, label: 'Switch right' }),
  cross: track(
    [line(0, 1, 0, 0, 0, SHORT), line(2, 3, SHORT / 2, -SHORT / 2, Math.PI / 2, SHORT)],
    { label: 'Crossing' },
  ),
  // Ramps climb one level. `ramp: 1` rises from connector 0 to 1, `ramp: -1` falls.
  rampUp: track([line(0, 1, 0, 0, 0, LONG)], { ramp: 1, label: 'Ramp up' }),
  rampDown: track([line(0, 1, 0, 0, 0, LONG)], { ramp: -1, label: 'Ramp down' }),
  // A bridge span always stands on piers, at least one level up.
  viaduct: track([line(0, 1, 0, 0, 0, LONG)], { minLevel: 1, label: 'Bridge' }),
  bridge: track([line(0, 1, 0, 0, 0, LONG * 2)], { label: 'River bridge' }),
  tunnel: track([line(0, 1, 0, 0, 0, LONG)], { label: 'Tunnel' }),
  station: track([line(0, 1, 0, 0, 0, LONG)], { station: true, label: 'Station' }),
  tree: decor(28, { label: 'Tree' }),
  house: decor(38, { label: 'House' }),
};

// Scenery reaches beyond the rails, so widen the drawing bounds for it.
TYPES.bridge.radius += 90;
TYPES.tunnel.radius += 30;
TYPES.station.radius += 50;
TYPES.tunnel.box.y0 = -42;
TYPES.tunnel.box.y1 = 42;
TYPES.station.box.y0 = -72;
TYPES.bridge.box.y0 = -146;
TYPES.bridge.box.y1 = 146;

export const TRAY_ORDER = [
  'straight', 'short', 'curveL', 'curveR', 'switchL', 'switchR',
  'cross', 'rampUp', 'viaduct', 'rampDown', 'bridge', 'tunnel', 'station', 'tree', 'house',
];

/** Height of a ramp above its base, 0 to 1, at fraction f from connector 0. */
export function rampRise(T, f) {
  const g = Math.min(1, Math.max(0, T.ramp > 0 ? f : 1 - f));
  return g * g * (3 - 2 * g);
}

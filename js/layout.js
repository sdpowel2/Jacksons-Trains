// The track layout: placed pieces and the joints between their connectors.

import { TYPES, W, MAX_LEVEL } from './pieces.js';

// Wooden track has some give. Two ends that nearly meet still join, so loops
// that are a few millimetres out close anyway, like the real thing.
export const JOIN_DIST = 30;
export const JOIN_ANGLE = 0.5;

const TAU = Math.PI * 2;
export const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

export class Layout {
  constructor() {
    this.pieces = [];
    this.byId = new Map();
    this.joints = new Map();
    this.nextId = 1;
  }

  get(id) { return this.byId.get(id); }

  add(type, x, y, rot, state = 0, level = 0) {
    const piece = { id: this.nextId++, type, x, y, rot, state, level, ver: 0, floating: false };
    this.pieces.push(piece);
    this.byId.set(piece.id, piece);
    return piece;
  }

  remove(piece) {
    const i = this.pieces.indexOf(piece);
    if (i >= 0) this.pieces.splice(i, 1);
    this.byId.delete(piece.id);
  }

  raise(piece) {
    const i = this.pieces.indexOf(piece);
    if (i >= 0) { this.pieces.splice(i, 1); this.pieces.push(piece); }
  }

  clear() {
    this.pieces = [];
    this.byId.clear();
    this.joints.clear();
  }

  toWorld(piece, lx, ly) {
    const c = Math.cos(piece.rot), s = Math.sin(piece.rot);
    return { x: piece.x + lx * c - ly * s, y: piece.y + lx * s + ly * c };
  }

  toLocal(piece, wx, wy) {
    const c = Math.cos(piece.rot), s = Math.sin(piece.rot);
    const dx = wx - piece.x, dy = wy - piece.y;
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }

  center(piece) {
    const T = TYPES[piece.type];
    return this.toWorld(piece, T.cx, T.cy);
  }

  /** How high a connector sits: 0 is on the mat. Ramps have one end a level up. */
  connLevel(piece, ci) {
    const ramp = TYPES[piece.type].ramp;
    if (!ramp) return piece.level;
    return piece.level + (ramp > 0 ? ci : 1 - ci);
  }

  /** Drawing height of a piece: ramps sit between their two levels. */
  z(piece) {
    return piece.level + (TYPES[piece.type].ramp ? 0.5 : 0);
  }

  /** World position, outward angle and level of a connector. */
  conn(piece, ci) {
    const c = TYPES[piece.type].conns[ci];
    const p = this.toWorld(piece, c.x, c.y);
    return { x: p.x, y: p.y, a: c.a + piece.rot, pid: piece.id, ci, level: this.connLevel(piece, ci) };
  }

  /** The level a loose piece of this type rests at. */
  restLevel(type) { return TYPES[type].minLevel || 0; }

  /**
   * The type and level a piece needs so its connector k meets an end at `level`.
   * Plain track takes the level of whatever it joins. A ramp joined by its wrong
   * end turns into its mirror image (up becomes down). Returns null if it cannot fit.
   */
  adapt(type, k, level) {
    const T = TYPES[type];
    if (!T.ramp) return level >= (T.minLevel || 0) ? { type, level } : null;
    const endIsLow = T.ramp > 0 ? k === 0 : k === 1;
    if (endIsLow) {
      if (level < MAX_LEVEL) return { type, level };
      return { type: T.ramp > 0 ? 'rampDown' : 'rampUp', level: level - 1 };
    }
    if (level > 0) return { type, level: level - 1 };
    return { type: T.ramp > 0 ? 'rampDown' : 'rampUp', level: 0 };
  }

  /** The pose a new piece needs so its connector k plugs into `target`. */
  attachPose(type, k, target) {
    const c = TYPES[type].conns[k];
    const rot = target.a + Math.PI - c.a;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    return {
      x: target.x - (c.x * cs - c.y * sn),
      y: target.y - (c.x * sn + c.y * cs),
      rot,
    };
  }

  /** Recompute which connectors are joined. Floating (held) pieces join nothing. */
  rebuild() {
    const all = [];
    for (const piece of this.pieces) {
      if (piece.floating) continue;
      const n = TYPES[piece.type].conns.length;
      for (let ci = 0; ci < n; ci++) all.push(this.conn(piece, ci));
    }
    const pairs = [];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        if (a.pid === b.pid || a.level !== b.level) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > JOIN_DIST) continue;
        if (Math.abs(angDiff(a.a, b.a + Math.PI)) > JOIN_ANGLE) continue;
        pairs.push({ a, b, d });
      }
    }
    pairs.sort((p, q) => p.d - q.d);
    this.joints.clear();
    this.jointList = [];
    for (const { a, b, d } of pairs) {
      const ka = `${a.pid}:${a.ci}`, kb = `${b.pid}:${b.ci}`;
      if (this.joints.has(ka) || this.joints.has(kb)) continue;
      this.joints.set(ka, { pid: b.pid, ci: b.ci, gap: d });
      this.joints.set(kb, { pid: a.pid, ci: a.ci, gap: d });
      this.jointList.push({ a, b, gap: d });
    }
    this.open = all.filter((c) => !this.joints.has(`${c.pid}:${c.ci}`));
  }

  joint(pid, ci) { return this.joints.get(`${pid}:${ci}`); }

  isOpen(pid, ci) {
    const piece = this.get(pid);
    return !!piece && !piece.floating && ci < TYPES[piece.type].conns.length && !this.joint(pid, ci);
  }

  jointCount(piece) {
    let n = 0;
    for (let ci = 0; ci < TYPES[piece.type].conns.length; ci++) if (this.joint(piece.id, ci)) n++;
    return n;
  }

  /** Topmost piece under a world point. */
  hit(wx, wy, slack = 8) {
    // Higher pieces are on top; among equals, the most recently touched.
    const order = this.pieces.map((piece, i) => ({ piece, i }))
      .sort((p, q) => this.z(q.piece) - this.z(p.piece) || q.i - p.i);
    for (const { piece } of order) {
      const T = TYPES[piece.type];
      const l = this.toLocal(piece, wx, wy);
      if (Math.hypot(l.x - T.cx, l.y - T.cy) > T.radius + slack) continue;
      if (!T.track) return piece;
      const reach = (W / 2 + slack) ** 2;
      for (const p of T.paths) {
        for (const q of p.mid) {
          if ((q[0] - l.x) ** 2 + (q[1] - l.y) ** 2 < reach) return piece;
        }
      }
    }
    return null;
  }

  bounds() {
    if (!this.pieces.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const piece of this.pieces) {
      const b = TYPES[piece.type].box;
      for (const [lx, ly] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
        const w = this.toWorld(piece, lx, ly);
        x0 = Math.min(x0, w.x); y0 = Math.min(y0, w.y);
        x1 = Math.max(x1, w.x); y1 = Math.max(y1, w.y);
      }
    }
    return { x0, y0, x1, y1 };
  }

  serialize() {
    const r2 = (n) => Math.round(n * 100) / 100;
    return {
      v: 1,
      pieces: this.pieces.map((p) => ({
        t: p.type, x: r2(p.x), y: r2(p.y), r: Math.round(p.rot * 1e6) / 1e6, s: p.state, l: p.level,
      })),
    };
  }

  load(data) {
    this.clear();
    if (!data || !Array.isArray(data.pieces)) return false;
    for (const p of data.pieces) {
      if (!TYPES[p.t] || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.r)) continue;
      const level = Math.min(MAX_LEVEL, Math.max(TYPES[p.t].minLevel || 0, Math.round(p.l) || 0));
      this.add(p.t, p.x, p.y, p.r, p.s ? 1 : 0, TYPES[p.t].ramp ? Math.min(level, MAX_LEVEL - 1) : level);
    }
    this.rebuild();
    return true;
  }

  /** Lay pieces end to end from a starting pose. Used for the starter loop. */
  chain(types, x, y, rot) {
    let target = { x, y, a: rot };
    for (const type of types) {
      const pose = this.attachPose(type, 0, target);
      const piece = this.add(type, pose.x, pose.y, pose.rot);
      target = this.conn(piece, 1);
    }
    this.rebuild();
  }
}

/** The loop a new player starts with. `upright` turns it to suit a phone held upright. */
export function starterLoop(layout, upright = false) {
  layout.clear();
  layout.chain(
    [
      'station', 'straight', 'curveR', 'curveR', 'curveR', 'curveR',
      'straight', 'tunnel', 'curveR', 'curveR', 'curveR', 'curveR',
    ],
    -160, -200, 0,
  );
  layout.add('tree', -250, -40, 0);
  layout.add('tree', 40, 10, 0);
  layout.add('house', -70, -30, 0);
  layout.add('tree', 300, -330, 0);
  if (upright) {
    for (const piece of layout.pieces) {
      [piece.x, piece.y] = [-piece.y, piece.x];
      if (TYPES[piece.type].track) piece.rot += Math.PI / 2;
    }
  }
  layout.rebuild();
}

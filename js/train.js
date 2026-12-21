// The train: an engine and wagons that follow a remembered route of path
// segments, so every wagon takes the same way through switches as the engine.

import { TYPES, pathPose, rampRise } from './pieces.js';
import { CARS, DEFAULT_TRAIN } from './cars.js';
import { angDiff } from './layout.js';

const COUPLING = 5;
const STATION_STOP = 2.4;   // seconds waiting at a platform
const BUMP_PAUSE = 0.45;    // seconds resting at the end of the line

export class Train {
  constructor(layout, kinds = DEFAULT_TRAIN) {
    this.layout = layout;
    this.route = [];
    this.setCars(kinds);
    this.headS = 0;
    this.forward = true;    // false while the engine pushes its wagons backwards
    this.speed = 0;
    this.pause = 0;
    this.odo = 0;
    this.events = [];
  }

  /** Make the train up from a list of car kinds, front first. */
  setCars(kinds) {
    const list = kinds.filter((k) => CARS[k]);
    this.cars = (list.length ? list : DEFAULT_TRAIN).map((kind) => ({ kind, len: CARS[kind].len }));
    let at = 0;
    for (const car of this.cars) {
      car.at = at + car.len / 2;      // centre, measured from the front of the train
      at += car.len + COUPLING;
    }
    this.length = at - COUPLING;
    if (this.route.length) this.buildTail();
  }

  /** Put a new train on a piece, with its wagons trailing back along the track. */
  static spawn(layout, piece, kinds) {
    const t = new Train(layout, kinds);
    const seg = t.pieceSeg(piece, 0, 1);
    t.route = [seg];
    t.headS = Math.max(0, seg.len - 4);
    t.buildTail();
    return t;
  }

  pieceSeg(piece, pi, dir) {
    return { pid: piece.id, ver: piece.ver, pi, dir, len: TYPES[piece.type].paths[pi].len };
  }

  /** World pose (with travel heading) at distance s into a segment. */
  segPose(seg, s) {
    if (seg.gap) {
      const f = seg.len ? Math.min(1, Math.max(0, s / seg.len)) : 0;
      return {
        x: seg.x0 + (seg.x1 - seg.x0) * f,
        y: seg.y0 + (seg.y1 - seg.y0) * f,
        h: seg.h0 + angDiff(seg.h1, seg.h0) * f,
      };
    }
    const piece = this.layout.get(seg.pid);
    if (!piece) return { x: 0, y: 0, h: 0 };
    const path = TYPES[piece.type].paths[seg.pi];
    const l = pathPose(path, seg.dir > 0 ? s : seg.len - s);
    const w = this.layout.toWorld(piece, l.x, l.y);
    return { x: w.x, y: w.y, h: l.h + piece.rot + (seg.dir > 0 ? 0 : Math.PI) };
  }

  /** How many levels above the mat the track is at distance s into a segment. */
  segAlt(seg, s) {
    if (seg.gap) return seg.alt;
    const piece = this.layout.get(seg.pid);
    if (!piece) return 0;
    const T = TYPES[piece.type];
    if (!T.ramp) return piece.level;
    return piece.level + rampRise(T, (seg.dir > 0 ? s : seg.len - s) / seg.len);
  }

  /** +1 while the front of the train is climbing, -1 while descending, else 0. */
  slope() {
    const seg = this.route[this.route.length - 1];
    if (!seg || seg.gap) return 0;
    const piece = this.layout.get(seg.pid);
    const ramp = piece ? TYPES[piece.type].ramp : 0;
    return ramp ? ramp * seg.dir : 0;
  }

  /** Pose at distance d behind the front of the train. */
  poseBehind(d) {
    let pos = this.headS - d;
    let i = this.route.length - 1;
    while (pos < 0 && i > 0) { i--; pos += this.route[i].len; }
    if (pos < 0) {
      // Ran out of track behind: the last wagons sit on the mat in a line.
      const p = this.segPose(this.route[0], 0);
      return {
        x: p.x + pos * Math.cos(p.h), y: p.y + pos * Math.sin(p.h), h: p.h,
        seg: null, alt: this.segAlt(this.route[0], 0),
      };
    }
    const p = this.segPose(this.route[i], pos);
    p.seg = this.route[i];
    p.alt = this.segAlt(this.route[i], pos);
    return p;
  }

  /** Centre pose of each car, engine first. Heading points the way the car faces. */
  carPoses() {
    return this.cars.map((car) => {
      const d = this.forward ? car.at : this.length - car.at;
      const axle = car.len * 0.3;
      const a = this.poseBehind(d - axle);
      const b = this.poseBehind(d + axle);
      const mid = this.poseBehind(d);
      let h = Math.atan2(a.y - b.y, a.x - b.x);
      if (!this.forward) h += Math.PI;
      return { car, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, h, seg: mid.seg, alt: mid.alt };
    });
  }

  enginePose() { return this.carPoses()[0]; }

  // --- finding the way -----------------------------------------------------

  entering(pid, ci, towards) {
    // Paths of piece `pid` that start (towards = false) or finish (true) at connector ci.
    const piece = this.layout.get(pid);
    if (!piece) return null;
    const T = TYPES[piece.type];
    const options = [];
    T.paths.forEach((p, i) => {
      if (towards) {
        if (p.b === ci) options.push({ i, dir: 1 });
        else if (p.a === ci) options.push({ i, dir: -1 });
      } else if (p.a === ci) options.push({ i, dir: 1 });
      else if (p.b === ci) options.push({ i, dir: -1 });
    });
    if (!options.length) return null;
    let pick = options[0];
    if (options.length > 1) pick = options.find((o) => o.i === piece.state) || pick;
    else if (T.sw && !towards) piece.state = pick.i;   // trailing through sets the points
    return this.pieceSeg(piece, pick.i, pick.dir);
  }

  gapBetween(from, to) {
    const a = this.segPose(from, from.len);
    const b = this.segPose(to, 0);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) return null;
    return {
      gap: true, len, x0: a.x, y0: a.y, h0: a.h, x1: b.x, y1: b.y, h1: b.h, from, to,
      alt: this.segAlt(to, 0),
    };
  }

  nextSegs(seg) {
    if (seg.gap) {
      const piece = this.layout.get(seg.to.pid);
      return piece ? [{ ...seg.to }] : null;
    }
    const piece = this.layout.get(seg.pid);
    if (!piece) return null;
    const path = TYPES[piece.type].paths[seg.pi];
    const j = this.layout.joint(piece.id, seg.dir > 0 ? path.b : path.a);
    if (!j) return null;
    const next = this.entering(j.pid, j.ci, false);
    if (!next) return null;
    const gap = this.gapBetween(seg, next);
    return gap ? [gap, next] : [next];
  }

  prevSegs(seg) {
    if (seg.gap) {
      const piece = this.layout.get(seg.from.pid);
      return piece ? [{ ...seg.from }] : null;
    }
    const piece = this.layout.get(seg.pid);
    if (!piece) return null;
    const path = TYPES[piece.type].paths[seg.pi];
    const j = this.layout.joint(piece.id, seg.dir > 0 ? path.a : path.b);
    if (!j) return null;
    const prev = this.entering(j.pid, j.ci, true);
    if (!prev) return null;
    const gap = this.gapBetween(prev, seg);
    return gap ? [prev, gap] : [prev];
  }

  routeBehind() {
    let total = this.headS;
    for (let i = 0; i < this.route.length - 1; i++) total += this.route[i].len;
    return total;
  }

  buildTail() {
    let total = this.routeBehind();
    const tries = 80 + this.cars.length * 4;
    for (let n = 0; n < tries && total < this.length + 20; n++) {
      const prev = this.prevSegs(this.route[0]);
      if (!prev) break;
      this.route.unshift(...prev);
      for (const s of prev) total += s.len;
    }
  }

  trim() {
    let total = this.routeBehind();
    while (this.route.length > 1 && total - this.route[0].len >= this.length + 20) {
      total -= this.route[0].len;
      this.route.shift();
    }
  }

  // --- staying on a changing layout ---------------------------------------

  valid() {
    return this.route.every((seg) => {
      if (seg.gap) return true;
      const piece = this.layout.get(seg.pid);
      return piece && !piece.floating && piece.ver === seg.ver;
    });
  }

  /** After the track under the wagons changed, keep the engine where it is if we can. */
  reseat() {
    let i = this.route.length - 1;
    while (i >= 0 && this.route[i].gap) i--;
    const seg = this.route[i];
    const piece = seg && this.layout.get(seg.pid);
    if (!piece || piece.floating || piece.ver !== seg.ver) return false;
    if (i !== this.route.length - 1) this.headS = seg.len;
    this.route = [seg];
    this.buildTail();
    return true;
  }

  // --- moving ---------------------------------------------------------------

  update(dt, target) {
    if (this.pause > 0) {
      this.pause -= dt;
      this.speed = 0;
      if (this.pause <= 0 && this.waiting) { this.waiting = false; this.events.push('depart'); }
      return;
    }
    // Slow and steady up the ramp, a little quicker coming down.
    const slope = this.slope();
    const goal = target * (slope > 0 ? 0.7 : slope < 0 ? 1.2 : 1);
    this.speed += (goal - this.speed) * Math.min(1, dt * 2.5);
    if (target === 0 && this.speed < 2) this.speed = 0;
    if (this.speed > 0) this.advance(this.speed * dt);
  }

  advance(dist) {
    this.odo += dist;
    for (let guard = 0; dist > 0 && guard < 60; guard++) {
      const seg = this.route[this.route.length - 1];
      if (!seg.gap) {
        const piece = this.layout.get(seg.pid);
        if (piece && TYPES[piece.type].station) {
          const stopAt = seg.len - 4;
          if (this.headS < stopAt && this.headS + dist >= stopAt) {
            this.headS = stopAt;
            this.pause = STATION_STOP;
            this.waiting = true;
            this.speed = 0;
            this.events.push('station');
            break;
          }
        }
      }
      if (this.headS + dist <= seg.len) { this.headS += dist; break; }
      dist -= seg.len - this.headS;
      const next = this.nextSegs(seg);
      if (!next) {
        this.headS = seg.len;
        this.reverse();
        this.pause = BUMP_PAUSE;
        this.speed = 0;
        this.events.push('bump');
        break;
      }
      this.route.push(...next);
      this.headS = 0;
    }
    this.trim();
  }

  /** End of the line: the last wagon becomes the front and the train heads back. */
  reverse() {
    let pos = this.headS - this.length;
    let i = this.route.length - 1;
    while (pos < 0 && i > 0) { i--; pos += this.route[i].len; }
    pos = Math.max(0, pos);
    const flip = (seg) => (seg.gap
      ? { ...seg, x0: seg.x1, y0: seg.y1, h0: seg.h1 + Math.PI, x1: seg.x0, y1: seg.y0, h1: seg.h0 + Math.PI,
        from: flip(seg.to), to: flip(seg.from) }
      : { ...seg, dir: -seg.dir });
    const tailLen = this.route[i].len;
    this.route = this.route.slice(i).reverse().map(flip);
    this.headS = tailLen - pos;
    this.forward = !this.forward;
  }
}

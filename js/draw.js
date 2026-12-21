// Canvas drawing: the play mat, wooden track, scenery and the train.

import { TYPES, W, pathPose, rampRise } from './pieces.js';
import { CARS } from './cars.js';

const WOOD = '#f1d5a0';
const WOOD_PEG = '#e6c285';
const EDGE = '#c2924d';
const GROOVE_C = '#b88443';
const SHADOW = 'rgba(38, 66, 30, 0.28)';
const STONE = '#c3bcae';
const STONE_EDGE = '#8b8578';
const FASCIA = '#7d5a2f';

const TAU = Math.PI * 2;

// --- helpers -----------------------------------------------------------------

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function strokePts(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function local(ctx, piece, dx = 0, dy = 0) {
  ctx.save();
  ctx.translate(piece.x + dx, piece.y + dy);
  ctx.rotate(piece.rot);
}

// --- the mat -----------------------------------------------------------------

let matPattern = null;

function makeMat(ctx) {
  const size = 320;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#8cc56f';
  g.fillRect(0, 0, size, size);
  // A fixed sprinkle of felt flecks, so the mat looks the same every visit.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size, y = rnd() * size, len = 3 + rnd() * 5, a = rnd() * TAU;
    g.strokeStyle = rnd() > 0.5 ? 'rgba(255, 255, 220, 0.16)' : 'rgba(45, 105, 50, 0.16)';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = 20 + rnd() * (size - 40), y = 20 + rnd() * (size - 40);
    g.fillStyle = 'rgba(255, 255, 255, 0.7)';
    for (let k = 0; k < 5; k++) {
      circle(g, x + Math.cos((k * TAU) / 5) * 3.2, y + Math.sin((k * TAU) / 5) * 3.2, 2.1);
      g.fill();
    }
    g.fillStyle = '#f7c531';
    circle(g, x, y, 1.9);
    g.fill();
  }
  return ctx.createPattern(c, 'repeat');
}

export function drawMat(ctx, x0, y0, x1, y1) {
  if (!matPattern) matPattern = makeMat(ctx);
  ctx.fillStyle = matPattern;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

// --- track pieces ------------------------------------------------------------

function trackBody(ctx, T) {
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = W;
  for (const p of T.paths) strokePts(ctx, p.mid);
  ctx.strokeStyle = WOOD;
  ctx.lineWidth = W - 4;
  for (const p of T.paths) strokePts(ctx, p.mid);
  ctx.strokeStyle = GROOVE_C;
  ctx.lineWidth = 4.5;
  for (const p of T.paths) { strokePts(ctx, p.left); strokePts(ctx, p.right); }
  // Sawn ends
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  for (const c of T.conns) {
    const nx = -Math.sin(c.a) * (W / 2), ny = Math.cos(c.a) * (W / 2);
    const ix = -Math.cos(c.a), iy = -Math.sin(c.a);
    ctx.beginPath();
    ctx.moveTo(c.x + nx + ix, c.y + ny + iy);
    ctx.lineTo(c.x - nx + ix, c.y - ny + iy);
    ctx.stroke();
  }
}

function switchArrow(ctx, T, state) {
  const q = pathPose(T.paths[state] || T.paths[0], 62);
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(q.h);
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-6, -6.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-6, 6.5);
  ctx.closePath();
  ctx.fillStyle = '#f7c531';
  ctx.strokeStyle = '#8a5a1c';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  circle(ctx, 16, 0, 5);
  ctx.fillStyle = '#e2483d';
  ctx.fill();
  ctx.strokeStyle = '#8f2a22';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Stone piers that hold raised track up, poking out either side of the deck. */
function piers(ctx, T, piece) {
  ctx.fillStyle = STONE;
  ctx.strokeStyle = STONE_EDGE;
  ctx.lineWidth = 1.5;
  for (const p of T.paths) {
    let spots;
    if (T.ramp && piece.level === 0) {
      spots = T.ramp > 0 ? [[66, 5], [110, 8], [150, 11]] : [[94, 5], [50, 8], [10, 11]];
    } else {
      spots = p.len > 100 ? [[10, 11], [p.len / 2, 11], [p.len - 10, 11]] : [[10, 11], [p.len - 10, 11]];
    }
    for (const [t, out] of spots) {
      const q = pathPose(p, t);
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(q.h);
      rr(ctx, -6, -(W / 2 + out), 12, W + 2 * out, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** The dark underside that shows around the edge of a raised deck. */
function fascia(ctx, T, piece) {
  ctx.fillStyle = FASCIA;
  for (const p of T.paths) {
    const n = Math.max(2, Math.ceil(p.len / 8));
    const left = [], right = [];
    for (let i = 0; i <= n; i++) {
      const q = pathPose(p, (p.len * i) / n);
      const lift = T.ramp && piece.level === 0 ? rampRise(T, i / n) : 1;
      const off = W / 2 + 3 * lift;
      left.push([q.x + Math.sin(q.h) * off, q.y - Math.cos(q.h) * off]);
      right.push([q.x - Math.sin(q.h) * off, q.y + Math.cos(q.h) * off]);
    }
    ctx.beginPath();
    for (const [x, y] of left) ctx.lineTo(x, y);
    for (const [x, y] of right.reverse()) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
  }
}

/** Arrows on a ramp that point uphill. */
function rampMarks(ctx, T) {
  const d = T.ramp > 0 ? 1 : -1;
  ctx.strokeStyle = '#d0a660';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const x of [44, 80, 116]) {
    ctx.beginPath();
    ctx.moveTo(x - 5 * d, -5.5);
    ctx.lineTo(x + 4 * d, 0);
    ctx.lineTo(x - 5 * d, 5.5);
    ctx.stroke();
  }
}

/** The painted side girders of a bridge span. */
function girders(ctx, T) {
  const len = T.paths[0].len;
  for (const side of [-1, 1]) {
    const y = side * (W / 2 + 1);
    rr(ctx, 3, y - 4, len - 6, 8, 3);
    ctx.fillStyle = '#2f8f83';
    ctx.fill();
    ctx.strokeStyle = '#1e6158';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#c9efe8';
    for (let x = 12; x <= len - 12; x += 17) {
      circle(ctx, x, y, 1.6);
      ctx.fill();
    }
  }
}

/** A whole track piece in its own coordinates. */
function body(ctx, piece) {
  const T = TYPES[piece.type];
  const raised = piece.level > 0 || T.ramp;
  if (raised) {
    piers(ctx, T, piece);
    fascia(ctx, T, piece);
  }
  trackBody(ctx, T);
  if (T.ramp) rampMarks(ctx, T);
  if (piece.type === 'viaduct') girders(ctx, T);
  if (T.sw) switchArrow(ctx, T, piece.state);
}

/** Things that lie on the mat under the rails. */
function ground(ctx, piece) {
  if (piece.type === 'bridge') {
    rr(ctx, 96, -146, 128, 292, 62);
    ctx.fillStyle = '#d9c38d';
    ctx.fill();
    rr(ctx, 104, -138, 112, 276, 54);
    ctx.fillStyle = '#58b3ea';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const [wx, wy] of [[130, -96], [176, -70], [140, 64], [182, 100], [150, -44], [160, 108]]) {
      ctx.beginPath();
      ctx.moveTo(wx - 12, wy);
      ctx.quadraticCurveTo(wx - 6, wy - 6, wx, wy);
      ctx.quadraticCurveTo(wx + 6, wy + 6, wx + 12, wy);
      ctx.stroke();
    }
  } else if (piece.type === 'station') {
    rr(ctx, 6, -52, 148, 31, 5);
    ctx.fillStyle = '#ddd6c6';
    ctx.fill();
    ctx.strokeStyle = '#a9a18f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#f7c531';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.moveTo(12, -26);
    ctx.lineTo(148, -26);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Things that stand above the train: tunnel hill, station roof, railings, trees. */
function over(ctx, piece) {
  switch (piece.type) {
    case 'tunnel': {
      for (const x of [14, 136]) {
        rr(ctx, x, -25, 10, 50, 4);
        ctx.fillStyle = '#c1bbad';
        ctx.fill();
        ctx.strokeStyle = '#857f72';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      rr(ctx, 21, -40, 118, 80, 36);
      ctx.fillStyle = '#5fa04c';
      ctx.fill();
      ctx.strokeStyle = '#48843b';
      ctx.lineWidth = 3;
      ctx.stroke();
      rr(ctx, 34, -31, 82, 50, 25);
      ctx.fillStyle = '#74b45c';
      ctx.fill();
      for (const [bx, by, br] of [[58, -8, 7], [98, 6, 9], [80, -16, 5]]) {
        circle(ctx, bx, by, br);
        ctx.fillStyle = '#3f8e45';
        ctx.fill();
      }
      break;
    }
    case 'station': {
      rr(ctx, 40, -70, 80, 34, 4);
      ctx.fillStyle = '#d9473f';
      ctx.fill();
      ctx.strokeStyle = '#99302a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(44, -53);
      ctx.lineTo(116, -53);
      ctx.stroke();
      circle(ctx, 80, -53, 7.5);
      ctx.fillStyle = '#fffaf0';
      ctx.fill();
      ctx.strokeStyle = '#4b3a2a';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(80, -57.5);
      ctx.lineTo(80, -53);
      ctx.lineTo(83.5, -51);
      ctx.stroke();
      break;
    }
    case 'bridge': {
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const y = side * (W / 2 + 4);
        ctx.strokeStyle = '#a5322b';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(84, y);
        ctx.lineTo(236, y);
        ctx.stroke();
        ctx.strokeStyle = '#e2483d';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = '#fbe3a3';
        for (let x = 90; x <= 230; x += 28) {
          circle(ctx, x, y, 2.6);
          ctx.fill();
        }
      }
      break;
    }
    case 'tree': {
      circle(ctx, 4, 7, 24);
      ctx.fillStyle = SHADOW;
      ctx.fill();
      for (const [x, y, r] of [[-8, 4, 15], [9, 6, 14], [0, -8, 16]]) {
        circle(ctx, x, y, r);
        ctx.fillStyle = '#2f8a4b';
        ctx.fill();
      }
      for (const [x, y, r] of [[-9, 0, 10], [7, 2, 9], [-1, -11, 11]]) {
        circle(ctx, x, y, r);
        ctx.fillStyle = '#4aae60';
        ctx.fill();
      }
      circle(ctx, -4, -14, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();
      break;
    }
    case 'house': {
      const roofs = [['#e2483d', '#b9382f'], ['#3b86d6', '#2c69ab'], ['#f29a2e', '#c97a1c']];
      const [lit, dark] = roofs[piece.id % roofs.length];
      rr(ctx, -27, -20, 60, 50, 4);
      ctx.fillStyle = SHADOW;
      ctx.fill();
      rr(ctx, -30, -25, 60, 50, 3);
      ctx.fillStyle = '#fff4d6';
      ctx.fill();
      ctx.fillStyle = lit;
      ctx.fillRect(-28, -23, 56, 23);
      ctx.fillStyle = dark;
      ctx.fillRect(-28, 0, 56, 23);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(28, 0);
      ctx.stroke();
      ctx.fillStyle = '#7b5a43';
      ctx.fillRect(10, -17, 9, 9);
      ctx.fillStyle = '#4e382a';
      ctx.fillRect(12.5, -14.5, 4, 4);
      break;
    }
    default:
  }
}

export function drawGround(ctx, piece) {
  if (piece.type !== 'bridge' && piece.type !== 'station') return;
  local(ctx, piece);
  ground(ctx, piece);
  ctx.restore();
}

/** Shadow on the mat. Raised track throws its shadow further away. */
export function drawShadow(ctx, piece, lift = 1) {
  const T = TYPES[piece.type];
  if (!T.track) return;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = SHADOW;
  if (!T.ramp) {
    const far = lift + piece.level * 2.5;
    local(ctx, piece, 2 * far, 4 * far);
    ctx.lineWidth = W + (piece.level > 0 ? 6 : 0);
    for (const p of T.paths) strokePts(ctx, p.mid);
    ctx.restore();
    return;
  }
  // A ramp's shadow slides away from it as it climbs.
  local(ctx, piece);
  const cs = Math.cos(piece.rot), sn = Math.sin(piece.rot);
  ctx.lineWidth = W + 3;
  for (const p of T.paths) {
    const n = Math.ceil(p.len / 8);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const q = pathPose(p, (p.len * i) / n);
      const far = lift + (piece.level + rampRise(T, i / n)) * 2.5;
      const ox = 2 * far, oy = 4 * far;
      ctx.lineTo(q.x + ox * cs + oy * sn, q.y - ox * sn + oy * cs);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawGlow(ctx, piece, color = 'rgba(255, 255, 255, 0.75)') {
  const T = TYPES[piece.type];
  local(ctx, piece);
  if (T.track) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = W + 14;
    for (const p of T.paths) strokePts(ctx, p.mid);
  } else {
    circle(ctx, 0, 0, T.radius + 4);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

export function drawBody(ctx, piece) {
  const T = TYPES[piece.type];
  if (!T.track) return;
  local(ctx, piece);
  body(ctx, piece);
  ctx.restore();
}

export function drawOver(ctx, piece) {
  local(ctx, piece);
  over(ctx, piece);
  ctx.restore();
}

/** The peg that locks two pieces together, plus a sliver of wood over any gap. */
export function drawJoint(ctx, j) {
  const { a, b } = j;
  if (j.gap > 0.8) {
    const na = [-Math.sin(a.a), Math.cos(a.a)];
    const nb = [-Math.sin(b.a), Math.cos(b.a)];
    const h = W / 2;
    ctx.beginPath();
    ctx.moveTo(a.x + na[0] * h, a.y + na[1] * h);
    ctx.lineTo(a.x - na[0] * h, a.y - na[1] * h);
    ctx.lineTo(b.x + nb[0] * h, b.y + nb[1] * h);
    ctx.lineTo(b.x - nb[0] * h, b.y - nb[1] * h);
    ctx.closePath();
    ctx.fillStyle = WOOD;
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = GROOVE_C;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(a.x + na[0] * 9.5 * s, a.y + na[1] * 9.5 * s);
      ctx.lineTo(b.x - nb[0] * 9.5 * s, b.y - nb[1] * 9.5 * s);
      ctx.stroke();
    }
  }
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.a);
  ctx.fillStyle = WOOD_PEG;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-3, -3.2);
  ctx.lineTo(7, -3.2);
  ctx.arc(11.5, 0, 6, Math.PI + 0.55, Math.PI - 0.55, false);
  ctx.lineTo(-3, 3.2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** The dot at a free track end. The glowing one is where the next piece goes. */
export function drawOpenEnd(ctx, c, isActive, time, zoom) {
  const k = 1 / Math.max(0.55, Math.min(zoom, 1.4));
  const x = c.x + Math.cos(c.a) * 17 * k;
  const y = c.y + Math.sin(c.a) * 17 * k;
  if (c.level > 0) {
    // An end up in the air sits on a stone ring.
    circle(ctx, x + 2, y + 5, (isActive ? 17 : 12) * k);
    ctx.fillStyle = SHADOW;
    ctx.fill();
    circle(ctx, x, y, (isActive ? 17 : 12) * k);
    ctx.fillStyle = STONE;
    ctx.fill();
    ctx.strokeStyle = STONE_EDGE;
    ctx.lineWidth = 1.5 * k;
    ctx.stroke();
  }
  if (isActive) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    circle(ctx, x, y, (17 + pulse * 5) * k);
    ctx.fillStyle = 'rgba(255, 221, 87, 0.4)';
    ctx.fill();
    circle(ctx, x, y, 13 * k);
    ctx.fillStyle = '#ffd43b';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3 * k;
    ctx.stroke();
    ctx.strokeStyle = '#7a4a12';
    ctx.lineWidth = 3.4 * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 6 * k, y);
    ctx.lineTo(x + 6 * k, y);
    ctx.moveTo(x, y - 6 * k);
    ctx.lineTo(x, y + 6 * k);
    ctx.stroke();
  } else {
    circle(ctx, x, y, 8 * k);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(122, 74, 18, 0.55)';
    ctx.lineWidth = 2 * k;
    ctx.stroke();
  }
  return { x, y };
}

// --- the train ---------------------------------------------------------------

function magnet(ctx, x) {
  circle(ctx, x, 0, 3.2);
  ctx.fillStyle = '#b9bec7';
  ctx.fill();
  ctx.strokeStyle = '#6b717c';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function wheels(ctx, xs) {
  ctx.fillStyle = '#2a2a2e';
  for (const x of xs) {
    rr(ctx, x - 6, -17, 12, 7, 2.5);
    ctx.fill();
    rr(ctx, x - 6, 10, 12, 7, 2.5);
    ctx.fill();
  }
}

function engine(ctx) {
  magnet(ctx, 31);
  magnet(ctx, -31);
  wheels(ctx, [-18, 0, 18]);
  rr(ctx, -30, -13, 60, 26, 5);
  ctx.fillStyle = '#b8342b';
  ctx.fill();
  // boiler
  const g = ctx.createLinearGradient(0, -10, 0, 10);
  g.addColorStop(0, '#f2685c');
  g.addColorStop(0.45, '#e2483d');
  g.addColorStop(1, '#c2392f');
  rr(ctx, -6, -10.5, 35, 21, 7);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#f7c531';
  ctx.lineWidth = 2;
  for (const x of [2, 12]) {
    ctx.beginPath();
    ctx.moveTo(x, -10);
    ctx.lineTo(x, 10);
    ctx.stroke();
  }
  // buffer beam
  rr(ctx, 26.5, -12, 4, 24, 1.5);
  ctx.fillStyle = '#2a2a2e';
  ctx.fill();
  // chimney and dome
  circle(ctx, 20, 0, 6.2);
  ctx.fillStyle = '#2a2a2e';
  ctx.fill();
  circle(ctx, 20, 0, 3.4);
  ctx.fillStyle = '#55555c';
  ctx.fill();
  circle(ctx, 7, 0, 4.2);
  ctx.fillStyle = '#f7c531';
  ctx.fill();
  ctx.strokeStyle = '#b98a12';
  ctx.lineWidth = 1;
  ctx.stroke();
  // cab roof
  rr(ctx, -29, -14.5, 23, 29, 4);
  ctx.fillStyle = '#2f7fd1';
  ctx.fill();
  ctx.strokeStyle = '#1f5c9c';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  rr(ctx, -25, -10.5, 15, 21, 2.5);
  ctx.fillStyle = '#4c97e2';
  ctx.fill();
}

function diesel(ctx) {
  magnet(ctx, 30);
  magnet(ctx, -30);
  wheels(ctx, [-18, 0, 18]);
  rr(ctx, -29, -13.5, 58, 27, 6);
  ctx.fillStyle = '#2468b4';
  ctx.fill();
  rr(ctx, -26, -10.5, 36, 21, 3);
  ctx.fillStyle = '#3b86d6';
  ctx.fill();
  // roof grilles and fan
  ctx.fillStyle = '#1d4f8a';
  for (const x of [-23, -14]) {
    rr(ctx, x, -7.5, 6, 15, 1.5);
    ctx.fill();
  }
  circle(ctx, 1, 0, 5.2);
  ctx.fillStyle = '#c9d3df';
  ctx.fill();
  ctx.strokeStyle = '#5d6b7c';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-3.6, -3.6);
  ctx.lineTo(4.6, 3.6);
  ctx.moveTo(-3.6, 3.6);
  ctx.lineTo(4.6, -3.6);
  ctx.stroke();
  // cab windows and yellow nose
  rr(ctx, 11, -11.5, 6, 23, 2);
  ctx.fillStyle = '#1b2f45';
  ctx.fill();
  rr(ctx, 18.5, -12, 10, 24, 4);
  ctx.fillStyle = '#f7c531';
  ctx.fill();
  ctx.strokeStyle = '#2a2a2e';
  ctx.lineWidth = 2;
  for (const x of [21.5, 25.5]) {
    ctx.beginPath();
    ctx.moveTo(x, -9);
    ctx.lineTo(x, 9);
    ctx.stroke();
  }
}

function wagonBase(ctx, len, base, inner) {
  const h = len / 2;
  magnet(ctx, h + 1);
  magnet(ctx, -h - 1);
  wheels(ctx, [-h + 11, h - 11]);
  rr(ctx, -h, -13.5, len, 27, 4.5);
  ctx.fillStyle = base;
  ctx.fill();
  if (inner) {
    rr(ctx, -h + 3.5, -10, len - 7, 20, 2.5);
    ctx.fillStyle = inner;
    ctx.fill();
  }
}

const WAGONS = {
  logs(ctx) {
    wagonBase(ctx, 46, '#3fa45b', '#2e8246');
    for (const y of [-6.2, 0, 6.2]) {
      rr(ctx, -17, y - 2.7, 34, 5.4, 2.7);
      ctx.fillStyle = '#a87342';
      ctx.fill();
      circle(ctx, 14.5, y, 1.7);
      ctx.fillStyle = '#e6c08a';
      ctx.fill();
    }
  },
  blocks(ctx) {
    wagonBase(ctx, 46, '#f7c531', '#d6a51a');
    for (const [color, x, y] of [['#e2483d', -12, -4], ['#2f7fd1', 0, 3], ['#3fa45b', 11, -3]]) {
      rr(ctx, x - 5.5, y - 5.5, 11, 11, 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(x - 4, y - 4, 8, 2.5);
    }
  },
  coal(ctx) {
    wagonBase(ctx, 46, '#6b7079', '#3a3d44');
    const lumps = [[-13, -4, 5], [-5, 3, 5.5], [3, -4, 5], [11, 2, 5.5], [-12, 5, 4], [14, -5, 4], [5, 5, 4]];
    for (const [x, y, r] of lumps) {
      circle(ctx, x, y, r);
      ctx.fillStyle = '#1f2125';
      ctx.fill();
      circle(ctx, x - 1.5, y - 1.5, r * 0.3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fill();
    }
  },
  tanker(ctx) {
    wagonBase(ctx, 46, '#3a3d44', null);
    const g = ctx.createLinearGradient(0, -11, 0, 11);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#dfe5ec');
    g.addColorStop(1, '#a9b3bf');
    rr(ctx, -20.5, -11, 41, 22, 11);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = '#e2483d';
    ctx.fillRect(-5, -11, 10, 22);
    circle(ctx, 0, 0, 4.2);
    ctx.fillStyle = '#f4f6f8';
    ctx.fill();
    ctx.strokeStyle = '#6b717c';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  },
  boxcar(ctx) {
    wagonBase(ctx, 46, '#8f4630', null);
    rr(ctx, -21.5, -12, 43, 24, 3);
    ctx.fillStyle = '#b45a3c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 30, 15, 0.45)';
    ctx.lineWidth = 1.2;
    for (let x = -16; x <= 16; x += 6.4) {
      ctx.beginPath();
      ctx.moveTo(x, -11.5);
      ctx.lineTo(x, 11.5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#f1d5a0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-21, 0);
    ctx.lineTo(21, 0);
    ctx.stroke();
  },
  animals(ctx) {
    wagonBase(ctx, 46, '#9a7449', '#ecd88f');
    for (const [x, y, flip] of [[-9, -2.5, 1], [9.5, 2.5, -1]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(flip, 1);
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 5.4, 0, 0, TAU);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.strokeStyle = '#6b5a45';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = '#2f2a26';
      circle(ctx, -3, -1.6, 2.3);
      ctx.fill();
      circle(ctx, 2.4, 2.2, 1.9);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(8.6, 0, 3.4, 3, 0, 0, TAU);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.stroke();
      circle(ctx, 10.4, 0, 1.3);
      ctx.fillStyle = '#f2a7a0';
      ctx.fill();
      ctx.restore();
    }
  },
  coach(ctx) {
    wagonBase(ctx, 56, '#1f7f73', null);
    ctx.fillStyle = '#bfe9f5';
    for (let x = -22; x <= 16; x += 9.5) {
      ctx.fillRect(x, -13.5, 6, 2.6);
      ctx.fillRect(x, 10.9, 6, 2.6);
    }
    rr(ctx, -26, -10.5, 52, 21, 6);
    ctx.fillStyle = '#f6eed8';
    ctx.fill();
    ctx.strokeStyle = '#b9ad8c';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-21, 0);
    ctx.lineTo(21, 0);
    ctx.stroke();
    ctx.fillStyle = '#b9ad8c';
    for (const x of [-14, 0, 14]) {
      rr(ctx, x - 2.5, -1.8, 5, 3.6, 1.2);
      ctx.fill();
    }
  },
  caboose(ctx) {
    wagonBase(ctx, 44, '#3a3d44', null);
    rr(ctx, -17, -13, 34, 26, 3);
    ctx.fillStyle = '#c8342c';
    ctx.fill();
    ctx.strokeStyle = '#8f2a22';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    rr(ctx, -8, -9, 16, 18, 2.5);
    ctx.fillStyle = '#e2483d';
    ctx.fill();
    ctx.strokeStyle = '#f7c531';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#f7c531';
    for (const x of [-20.5, 18.5]) ctx.fillRect(x, -11, 2, 22);
  },
};

function drawCar(ctx, kind) {
  if (kind === 'engine') engine(ctx);
  else if (kind === 'diesel') diesel(ctx);
  else (WAGONS[kind] || WAGONS.blocks)(ctx);
}

/** Draw cars from their poses. Cars up on raised track are drawn a touch bigger. */
export function drawTrain(ctx, poses) {
  for (const p of poses) {
    ctx.save();
    ctx.translate(p.x + 2, p.y + 4);
    ctx.rotate(p.h);
    rr(ctx, -p.car.len / 2, -14, p.car.len, 28, 6);
    ctx.fillStyle = SHADOW;
    ctx.fill();
    ctx.restore();
  }
  for (let i = poses.length - 1; i >= 0; i--) {
    const p = poses[i];
    const k = 1 + 0.05 * (p.alt || 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.h);
    ctx.scale(k, k);
    drawCar(ctx, p.car.kind);
    ctx.restore();
  }
}

// --- particles ---------------------------------------------------------------

export function drawParticles(ctx, list) {
  for (const p of list) {
    const f = p.life / p.max;
    if (p.kind === 'puff') {
      circle(ctx, p.x, p.y, p.r * (1.9 - f));
      ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * f})`;
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin * (1 - f) * 6);
      ctx.globalAlpha = Math.min(1, f * 2);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? p.r * 0.45 : p.r;
        const a = (i * TAU) / 10 - Math.PI / 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

// --- tray pictures -----------------------------------------------------------

export function drawIcon(canvas, type, cssSize) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = canvas.height = Math.round(cssSize * dpr);
  canvas.style.width = canvas.style.height = `${cssSize}px`;
  const ctx = canvas.getContext('2d');
  const T = TYPES[type];
  const box = {
    bridge: { x0: 0, y0: -62, x1: 320, y1: 62 },
    tunnel: { x0: 0, y0: -44, x1: 160, y1: 44 },
    station: { x0: 0, y0: -74, x1: 160, y1: 24 },
    viaduct: { x0: 0, y0: -34, x1: 160, y1: 34 },
    rampUp: { x0: 0, y0: -33, x1: 160, y1: 33 },
    rampDown: { x0: 0, y0: -33, x1: 160, y1: 33 },
  }[type] || T.box;
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const scale = Math.min((cssSize - 8) / bw, (cssSize - 8) / bh, T.track ? 0.42 : 0.8);
  ctx.scale(dpr, dpr);
  ctx.translate(cssSize / 2, cssSize / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(box.x0 + box.x1) / 2, -(box.y0 + box.y1) / 2);
  const piece = { id: type === 'house' ? 3 : 1, type, x: 0, y: 0, rot: 0, state: 0, level: T.minLevel || 0 };
  if (type === 'bridge') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x0, box.y0, bw, bh);
    ctx.clip();
    ground(ctx, piece);
    ctx.restore();
  } else {
    ground(ctx, piece);
  }
  if (T.track) body(ctx, piece);
  over(ctx, piece);
  if (T.ramp) {
    // A badge so up and down are easy to tell apart.
    const up = T.ramp > 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bx = cssSize - 11, by = up ? 11 : cssSize - 11;
    circle(ctx, bx, by, 9);
    ctx.fillStyle = up ? '#35a853' : '#f08a24';
    ctx.fill();
    ctx.beginPath();
    const d = up ? -1 : 1;
    ctx.moveTo(bx, by + 4.5 * d);
    ctx.lineTo(bx - 4.5, by - 3 * d);
    ctx.lineTo(bx + 4.5, by - 3 * d);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
}

/** Picture of one train car, facing right, for the train builder. */
export function drawCarIcon(canvas, kind, cssW, cssH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  const len = CARS[kind].len;
  const scale = Math.min((cssW - 4) / (len + 8), (cssH - 4) / 36);
  ctx.scale(dpr, dpr);
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(scale, scale);
  drawCar(ctx, kind);
}

// Jackson's Trains: build a wooden railway on the mat, then send the train round.

import { TYPES, TRAY_ORDER, MAX_LEVEL, LONG, W, rampRise } from './pieces.js';
import { CARS, CAR_ORDER, DEFAULT_TRAIN } from './cars.js';
import { Layout, starterLoop } from './layout.js';
import { Train } from './train.js';
import * as draw from './draw.js';
import * as sound from './sound.js';

const STORE_KEY = 'jacksons-trains.v1';
const SLOW = 95;
const FAST = 210;
const TAU = Math.PI * 2;
const MAX_CARS = 200;

const $ = (id) => document.getElementById(id);
const canvas = $('mat');
const ctx = canvas.getContext('2d');
const tray = $('tray');
const trayRow = $('trayRow');
const carRow = $('carRow');
const strip = $('strip');
const pieceTools = $('pieceTools');

const layout = new Layout();
let train = null;
let trainCars = [...DEFAULT_TRAIN];   // the cars the train is made of, front first
let lastEngine = null;      // where the engine was last drawn
let running = false;
let fast = false;
let muted = false;

const cam = { x: 0, y: 0, z: 1 };
let camTo = null;           // camera glide target
let vw = 0, vh = 0, dpr = 1, trayH = 100;
const TOP_INSET = 64;

let active = null;          // the open end the next tapped piece joins: { pid, ci }
let selectedId = null;
let ghost = null;           // a piece being dragged out of the tray
let markers = [];           // open-end dots as drawn this frame
let particles = [];
const undoStack = [];
let time = 0;
let chuffRun = 0;
let chuffBeat = 0;

// --- view ----------------------------------------------------------------------

/**
 * An iPhone home-screen app that draws under the status bar can be told its
 * screen is shorter than it is, by exactly the height of that bar. The page then
 * stops short and a strip of bare mat shows below the tray. When the shortfall
 * matches the status bar, stretch the page by that much.
 */
function fixShortScreen() {
  const root = document.documentElement;
  let gap = 0;
  if (navigator.standalone === true) {
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    const long = Math.max(screen.width, screen.height), narrow = Math.min(screen.width, screen.height);
    const missing = (portrait ? long : narrow) - root.clientHeight;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:0;height:env(safe-area-inset-top,0px)';
    document.body.append(probe);
    const statusBar = probe.offsetHeight;
    probe.remove();
    if (missing > 0 && statusBar > 0 && Math.abs(missing - statusBar) <= 2) gap = missing;
  }
  root.style.setProperty('--gap', `${gap}px`);
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  fixShortScreen();
  vw = document.body.clientWidth;
  vh = document.body.clientHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  trayH = tray.offsetHeight;
  document.documentElement.style.setProperty('--tray-h', `${trayH}px`);
}

const toWorld = (sx, sy) => ({ x: cam.x + (sx - vw / 2) / cam.z, y: cam.y + (sy - vh / 2) / cam.z });
const toScreen = (wx, wy) => ({ x: (wx - cam.x) * cam.z + vw / 2, y: (wy - cam.y) * cam.z + vh / 2 });
const clampZoom = (z) => Math.min(2, Math.max(0.22, z));
const overTray = (sy) => sy > vh - trayH;
const upright = () => window.innerHeight > window.innerWidth * 1.15;

/** The part of the screen not covered by the sign or the tray. */
function workArea() {
  const top = TOP_INSET, bottom = vh - trayH;
  return { top, bottom, cx: vw / 2, cy: (top + bottom) / 2, w: vw, h: Math.max(80, bottom - top) };
}

/** A comfortable zoom for this screen: small phones see more mat, tablets see bigger pieces. */
function baseZoom() {
  const area = workArea();
  return Math.min(1.1, Math.max(0.5, Math.min(area.w, area.h) / 620));
}

function fitTarget() {
  const b = layout.bounds();
  const area = workArea();
  const to = { x: 0, y: 0, z: baseZoom() };
  if (b) {
    const bw = b.x1 - b.x0 + 50, bh = b.y1 - b.y0 + 50;
    to.z = clampZoom(Math.min((area.w - 16) / bw, (area.h - 12) / bh, to.z));
    to.x = (b.x0 + b.x1) / 2;
    to.y = (b.y0 + b.y1) / 2;
  }
  to.y -= (area.cy - vh / 2) / to.z;
  return to;
}

function fit(glide = true) {
  const to = fitTarget();
  if (glide) camTo = to;
  else { Object.assign(cam, to); camTo = null; }
}

/**
 * Keep a world point in view while building. If it has slipped off screen, pull
 * back to show the whole layout; once the layout is too big for that, just pan.
 */
function reveal(wx, wy, margin = 70) {
  const s = toScreen(wx, wy);
  const area = workArea();
  const m = Math.min(margin, vw / 5, area.h / 5);
  let dx = 0, dy = 0;
  if (s.x < m) dx = s.x - m;
  else if (s.x > vw - m) dx = s.x - (vw - m);
  if (s.y < area.top + m) dy = s.y - (area.top + m);
  else if (s.y > area.bottom - m) dy = s.y - (area.bottom - m);
  if (!dx && !dy) return;
  const whole = fitTarget();
  if (whole.z >= 0.34) {
    const z = Math.min(cam.z, whole.z);
    camTo = { x: whole.x, y: whole.y + (area.cy - vh / 2) / whole.z - (area.cy - vh / 2) / z, z };
  } else {
    camTo = { x: cam.x + dx / cam.z, y: cam.y + dy / cam.z, z: cam.z };
  }
}

// --- saving and undo -----------------------------------------------------------

const snapshot = () => ({ layout: layout.serialize(), muted, fast, cars: trainCars });

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(snapshot())); } catch { /* private mode */ }
}

function pushUndo() {
  undoStack.push(JSON.stringify(layout.serialize()));
  if (undoStack.length > 40) undoStack.shift();
}

function undo() {
  const last = undoStack.pop();
  if (!last) return;
  layout.load(JSON.parse(last));
  selectedId = null;
  active = null;
  sound.pop();
  commit();
}

// --- keeping everything in step after a change ---------------------------------

function isTrack(piece) { return TYPES[piece.type].track && !piece.floating; }

function syncTrain() {
  const tracks = layout.pieces.filter(isTrack);
  if (!tracks.length) {
    train = null;
    lastEngine = null;
    if (running) setRunning(false);
    return;
  }
  if (train && train.valid()) return;
  if (train && train.reseat()) return;
  let home = tracks.find((p) => TYPES[p.type].station) || tracks[0];
  if (lastEngine) {
    let best = Infinity;
    for (const p of tracks) {
      const c = layout.center(p);
      const d = Math.hypot(c.x - lastEngine.x, c.y - lastEngine.y);
      if (d < best) { best = d; home = p; }
    }
  }
  const speed = train ? train.speed : 0;
  train = Train.spawn(layout, home, trainCars);
  train.speed = speed;
}

function checkActive() {
  if (active && layout.isOpen(active.pid, active.ci)) return;
  const last = layout.open[layout.open.length - 1];
  active = last ? { pid: last.pid, ci: last.ci } : null;
}

function updateUI() {
  $('hint').hidden = layout.pieces.length > 0;
  $('undo').disabled = undoStack.length === 0;
  if (selectedId && !layout.get(selectedId)) selectedId = null;
  pieceTools.hidden = !selectedId;
}

function commit() {
  layout.rebuild();
  checkActive();
  syncTrain();
  updateUI();
  save();
}

// --- building ------------------------------------------------------------------

function stars(x, y, n = 14) {
  const colors = ['#f7c531', '#ffffff', '#e2483d', '#2f7fd1'];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.random() * 0.4;
    const v = 90 + Math.random() * 120;
    particles.push({
      kind: 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 7 + Math.random() * 6, life: 0.9, max: 0.9, color: colors[i % colors.length],
      spin: Math.random() - 0.5,
    });
  }
}

function puff(x, y, r = 7) {
  particles.push({
    kind: 'puff', x, y, vx: (Math.random() - 0.5) * 14, vy: -14 - Math.random() * 10,
    r, life: 1.1, max: 1.1,
  });
}

/**
 * Where a piece would click into place if one of its ends is close to a free end.
 * The piece takes the height of the end it joins; a ramp may flip between up and down.
 */
function snapPose(type, base, allowSnap = true) {
  const T = TYPES[type];
  if (allowSnap && T.conns.length) {
    const reach = Math.min(90, Math.max(40, 46 / cam.z));
    const cs = Math.cos(base.rot), sn = Math.sin(base.rot);
    let best = null;
    T.conns.forEach((c, k) => {
      const x = base.x + c.x * cs - c.y * sn;
      const y = base.y + c.x * sn + c.y * cs;
      for (const o of layout.open) {
        const d = Math.hypot(o.x - x, o.y - y);
        if (d >= reach || (best && d >= best.d)) continue;
        const fit = layout.adapt(type, k, o.level);
        if (fit) best = { d, k, o, fit };
      }
    });
    if (best) {
      return {
        ...layout.attachPose(type, best.k, best.o), snapped: true,
        type: best.fit.type, level: best.fit.level,
      };
    }
  }
  return { x: base.x, y: base.y, rot: base.rot, snapped: false, type, level: layout.restLevel(type) };
}

/** An empty patch of mat near the middle of the screen. */
function freeSpot(type) {
  const T = TYPES[type];
  const area = workArea();
  const c0 = toWorld(area.cx, area.cy);
  const isFree = (c) => layout.pieces.every((p) => {
    const pc = layout.center(p);
    return Math.hypot(pc.x - c.x, pc.y - c.y) > (TYPES[p.type].radius + T.radius) * 0.75;
  });
  for (let ring = 0; ring < 9; ring++) {
    const n = ring ? ring * 6 : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.7;
      const c = { x: c0.x + Math.cos(a) * ring * 95, y: c0.y + Math.sin(a) * ring * 95 };
      if (isFree(c)) return { x: c.x - T.cx, y: c.y - T.cy, rot: 0 };
    }
  }
  return { x: c0.x - T.cx, y: c0.y - T.cy, rot: 0 };
}

/** A piece has just landed: join it up, make some noise, choose the next free end. */
function placed(piece, follow) {
  layout.rebuild();
  const T = TYPES[piece.type];
  const joined = layout.jointCount(piece);
  const c = layout.center(piece);
  sound.clack();
  if (joined >= 2) {
    stars(c.x, c.y);
    sound.cheer();
  }
  if (T.track) {
    const n = T.conns.length;
    let next = null;
    for (let i = 1; i <= n && !next; i++) {
      const ci = i % n;
      if (layout.isOpen(piece.id, ci)) next = { pid: piece.id, ci };
    }
    if (!next && !(active && layout.isOpen(active.pid, active.ci))) {
      let best = Infinity;
      for (const o of layout.open) {
        const d = Math.hypot(o.x - c.x, o.y - c.y);
        if (d < best) { best = d; next = { pid: o.pid, ci: o.ci }; }
      }
    }
    if (next) active = next;
  }
  if (follow) {
    const end = active && layout.isOpen(active.pid, active.ci) && T.track
      ? layout.conn(layout.get(active.pid), active.ci) : null;
    if (end) reveal(end.x + Math.cos(end.a) * 60, end.y + Math.sin(end.a) * 60);
    else reveal(c.x, c.y);
  }
}

/** Tapping a piece in the tray adds it to the glowing end of the track. */
function appendPiece(type) {
  const T = TYPES[type];
  pushUndo();
  let piece;
  let end = T.track && active && layout.isOpen(active.pid, active.ci)
    ? layout.conn(layout.get(active.pid), active.ci) : null;
  if (end) {
    let fit = layout.adapt(type, 0, end.level);
    if (!fit) {
      // A bridge span has to be up in the air, so climb a ramp to it first.
      const up = layout.adapt('rampUp', 0, end.level);
      const at = layout.attachPose(up.type, 0, end);
      end = layout.conn(layout.add(up.type, at.x, at.y, at.rot, 0, up.level), 1);
      fit = layout.adapt(type, 0, end.level);
    }
    const pose = layout.attachPose(fit.type, 0, end);
    piece = layout.add(fit.type, pose.x, pose.y, pose.rot, 0, fit.level);
  } else {
    const pose = freeSpot(type);
    piece = layout.add(type, pose.x, pose.y, pose.rot, 0, layout.restLevel(type));
  }
  selectedId = null;
  placed(piece, true);
  commit();
}

function removePiece(piece) {
  const c = layout.center(piece);
  layout.remove(piece);
  if (selectedId === piece.id) selectedId = null;
  for (let i = 0; i < 5; i++) puff(c.x + (Math.random() - 0.5) * 40, c.y + (Math.random() - 0.5) * 30, 9);
  sound.pop();
}

// --- the train's controls ------------------------------------------------------

function setRunning(on) {
  const go = $('go');
  if (on && !train) {
    go.classList.remove('nope');
    void go.offsetWidth;
    go.classList.add('nope');
    sound.bump();
    return;
  }
  running = on;
  go.setAttribute('aria-pressed', String(on));
  go.setAttribute('aria-label', on ? 'Stop' : 'Go');
  if (on) sound.whistle();
}

function toot() {
  sound.whistle();
  if (!lastEngine) return;
  for (let i = 0; i < 4; i++) {
    puff(lastEngine.x + Math.cos(lastEngine.h) * 20, lastEngine.y + Math.sin(lastEngine.h) * 20, 6 + i * 2);
  }
}

// --- touch on the mat ----------------------------------------------------------

const pointers = new Map();
let gesture = null;

function hitMarker(w) {
  const reach = Math.max(22, 26 / cam.z);
  let best = null;
  for (const m of markers) {
    const d = Math.hypot(m.x - w.x, m.y - w.y);
    if (d < reach && (!best || d < best.d)) best = { d, m };
  }
  return best && best.m;
}

function hitTrain(w) {
  if (!train) return false;
  const reach = Math.max(24, 24 / cam.z);
  return train.carPoses().some((p) => Math.hypot(p.x - w.x, p.y - w.y) < reach);
}

function beginMove(g, piece) {
  pushUndo();
  selectedId = null;
  const grab = toWorld(g.sx, g.sy);
  piece.floating = true;
  piece.ver++;
  layout.raise(piece);
  layout.rebuild();
  checkActive();
  syncTrain();
  updateUI();
  g.move = { piece, type: piece.type, rot: piece.rot, gx: grab.x - piece.x, gy: grab.y - piece.y, snapped: false };
  tray.classList.add('binning');
}

function updateMove(g, sx, sy) {
  const { piece } = g.move;
  const w = toWorld(sx, sy);
  const bin = overTray(sy);
  tray.classList.toggle('over', bin);
  const pose = snapPose(g.move.type, { x: w.x - g.move.gx, y: w.y - g.move.gy, rot: g.move.rot }, !bin);
  if (pose.snapped && !g.move.snapped) sound.tick();
  g.move.snapped = pose.snapped;
  piece.x = pose.x;
  piece.y = pose.y;
  piece.rot = pose.rot;
  piece.type = pose.type;
  piece.level = pose.level;
}

function endMove(g, sy, cancelled) {
  const { piece } = g.move;
  piece.floating = false;
  piece.ver++;
  tray.classList.remove('binning', 'over');
  if (!cancelled && overTray(sy)) removePiece(piece);
  else placed(piece, false);
  commit();
}

function startPinch() {
  if (gesture && gesture.move) endMove(gesture, 0, true);
  const [a, b] = [...pointers.values()];
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const w = toWorld(mx, my);
  camTo = null;
  gesture = { pinch: true, d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z0: cam.z, wx: w.x, wy: w.y };
}

function updatePinch() {
  const [a, b] = [...pointers.values()];
  if (!a || !b) return;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  cam.z = clampZoom(gesture.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.d0));
  cam.x = gesture.wx - (mx - vw / 2) / cam.z;
  cam.y = gesture.wy - (my - vh / 2) / cam.z;
}

function tap(target) {
  if (target.kind === 'end') {
    active = { pid: target.m.pid, ci: target.m.ci };
    selectedId = null;
    sound.tick();
  } else if (target.kind === 'train') {
    toot();
  } else if (target.kind === 'piece') {
    const piece = target.piece;
    if (TYPES[piece.type].sw) {
      piece.state = piece.state ? 0 : 1;
      sound.tick();
      selectedId = piece.id;
      save();
    } else {
      selectedId = selectedId === piece.id ? null : piece.id;
    }
  } else {
    selectedId = null;
  }
  updateUI();
}

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) { startPinch(); return; }
  if (pointers.size > 2) return;
  const w = toWorld(e.clientX, e.clientY);
  let target = { kind: 'mat' };
  const m = hitMarker(w);
  if (m) target = { kind: 'end', m };
  else if (hitTrain(w)) target = { kind: 'train' };
  else {
    const piece = layout.hit(w.x, w.y, Math.max(6, 10 / cam.z));
    if (piece) target = { kind: 'piece', piece };
  }
  gesture = { id: e.pointerId, sx: e.clientX, sy: e.clientY, target, moved: false, camX: cam.x, camY: cam.y };
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX;
  p.y = e.clientY;
  if (!gesture) return;
  if (gesture.pinch) { updatePinch(); return; }
  if (gesture.id !== e.pointerId) return;
  const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
  if (!gesture.moved) {
    if (Math.hypot(dx, dy) < 9) return;
    gesture.moved = true;
    if (gesture.target.kind === 'piece') beginMove(gesture, gesture.target.piece);
    else camTo = null;
  }
  if (gesture.move) updateMove(gesture, e.clientX, e.clientY);
  else {
    cam.x = gesture.camX - dx / cam.z;
    cam.y = gesture.camY - dy / cam.z;
  }
});

function release(e, cancelled) {
  sound.unlock();
  pointers.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.pinch) {
    if (pointers.size < 2) gesture = null;
    return;
  }
  if (gesture.id !== e.pointerId) return;
  const g = gesture;
  gesture = null;
  if (g.move) endMove(g, e.clientY, cancelled);
  else if (!g.moved && !cancelled) tap(g.target);
}

canvas.addEventListener('pointerup', (e) => release(e, false));
canvas.addEventListener('pointercancel', (e) => release(e, true));

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const w = toWorld(e.clientX, e.clientY);
  camTo = null;
  cam.z = clampZoom(cam.z * Math.exp(-e.deltaY * 0.0015));
  cam.x = w.x - (e.clientX - vw / 2) / cam.z;
  cam.y = w.y - (e.clientY - vh / 2) / cam.z;
}, { passive: false });

for (const type of ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick']) {
  document.addEventListener(type, (e) => e.preventDefault());
}

// --- the tray ------------------------------------------------------------------

let press = null;
let lastDragEnd = 0;

function moveGhost(sx, sy) {
  const T = TYPES[ghost.base];
  const w = toWorld(sx, sy - 46);       // hold the piece above the finger so it can be seen
  const bin = overTray(sy);
  const pose = snapPose(ghost.base, { x: w.x - T.cx, y: w.y - T.cy, rot: 0 }, !bin);
  if (pose.snapped && !ghost.snapped) sound.tick();
  Object.assign(ghost, pose, { hidden: bin });
}

function buildTray() {
  const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tile')) || 68;
  trayRow.textContent = '';
  for (const type of TRAY_ORDER) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.dataset.type = type;
    tile.setAttribute('aria-label', TYPES[type].label);
    const icon = document.createElement('canvas');
    draw.drawIcon(icon, type, size - 10);
    tile.append(icon);

    tile.addEventListener('pointerdown', (e) => {
      sound.unlock();
      press = { id: e.pointerId, sx: e.clientX, sy: e.clientY, dragging: false };
    });
    tile.addEventListener('pointermove', (e) => {
      if (!press || press.id !== e.pointerId) return;
      const dx = e.clientX - press.sx, dy = e.clientY - press.sy;
      if (!press.dragging) {
        if (!(dy < -12 && -dy > Math.abs(dx))) return;
        press.dragging = true;
        try { tile.setPointerCapture(e.pointerId); } catch { /* fine */ }
        selectedId = null;
        updateUI();
        ghost = { type, base: type, level: layout.restLevel(type), x: 0, y: 0, rot: 0, snapped: false, hidden: false };
      }
      moveGhost(e.clientX, e.clientY);
    });
    const finish = (e, cancelled) => {
      sound.unlock();
      if (!press || press.id !== e.pointerId) return;
      const wasDragging = press.dragging;
      press = null;
      if (!wasDragging) return;
      lastDragEnd = performance.now();
      const g = ghost;
      ghost = null;
      if (cancelled || !g || overTray(e.clientY)) return;
      pushUndo();
      const piece = layout.add(g.type, g.x, g.y, g.rot, 0, g.level);
      placed(piece, false);
      commit();
    };
    tile.addEventListener('pointerup', (e) => finish(e, false));
    tile.addEventListener('pointercancel', (e) => finish(e, true));
    tile.addEventListener('click', () => {
      if (performance.now() - lastDragEnd < 350) return;
      appendPiece(type);
    });
    trayRow.append(tile);
  }
}

// --- the train builder ---------------------------------------------------------

function nope(el) {
  el.classList.remove('nope');
  void el.offsetWidth;
  el.classList.add('nope');
  sound.bump();
}

/** The row showing the train as it is now. Tap a car to take it off. */
function buildStrip() {
  strip.textContent = '';
  trainCars.forEach((kind, i) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('aria-label', `Take off the ${CARS[kind].label.toLowerCase()}`);
    const icon = document.createElement('canvas');
    draw.drawCarIcon(icon, kind, Math.round(CARS[kind].len * 0.95) + 6, 34);
    chip.append(icon);
    chip.addEventListener('click', () => { sound.unlock(); removeCar(i, chip); });
    strip.append(chip);
  });
}

function carsChanged() {
  if (train) train.setCars(trainCars);
  buildStrip();
  save();
}

function addCar(kind, tile) {
  if (trainCars.length >= MAX_CARS) { nope(tile); return; }
  trainCars.push(kind);
  carsChanged();
  sound.clack();
  const last = strip.lastElementChild;
  if (last) last.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function removeCar(i, chip) {
  if (trainCars.length <= 1) { nope(chip); return; }   // a train needs at least one car
  trainCars.splice(i, 1);
  carsChanged();
  sound.pop();
}

function buildCarTray() {
  const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tile')) || 68;
  carRow.textContent = '';
  for (const kind of CAR_ORDER) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.dataset.car = kind;
    tile.setAttribute('aria-label', `Add a ${CARS[kind].label.toLowerCase()}`);
    const icon = document.createElement('canvas');
    draw.drawCarIcon(icon, kind, size - 8, Math.round((size - 8) * 0.62));
    tile.append(icon);
    tile.addEventListener('click', () => { sound.unlock(); addCar(kind, tile); });
    carRow.append(tile);
  }
  draw.drawIcon($('tabTrack').querySelector('canvas'), 'curveL', 36);
  draw.drawCarIcon($('tabTrain').querySelector('canvas'), 'engine', 44, 28);
}

/** Switch the tray between track pieces and train cars. */
function setMode(mode) {
  const building = mode === 'train';
  tray.dataset.mode = mode;
  trayRow.hidden = building;
  carRow.hidden = !building;
  strip.hidden = !building;
  $('tabTrack').setAttribute('aria-selected', String(!building));
  $('tabTrain').setAttribute('aria-selected', String(building));
  resize();
}

$('tabTrack').addEventListener('click', () => { sound.unlock(); sound.tick(); setMode('track'); });
$('tabTrain').addEventListener('click', () => {
  sound.unlock();
  sound.tick();
  setMode('train');
  if (lastEngine) reveal(lastEngine.x, lastEngine.y);
});

// --- buttons -------------------------------------------------------------------

$('go').addEventListener('click', () => { sound.unlock(); setRunning(!running); });

$('speed').addEventListener('click', () => {
  sound.unlock();
  fast = !fast;
  $('speed').setAttribute('aria-pressed', String(fast));
  sound.tick();
  save();
});

$('sound').addEventListener('click', () => {
  sound.unlock();
  muted = !muted;
  sound.setMuted(muted);
  $('sound').setAttribute('aria-pressed', String(!muted));
  sound.tick();
  save();
});

$('undo').addEventListener('click', () => { sound.unlock(); undo(); });
$('fit').addEventListener('click', () => { sound.unlock(); sound.tick(); fit(); });

$('rotate').addEventListener('click', () => {
  const piece = layout.get(selectedId);
  if (!piece) return;
  pushUndo();
  const before = layout.center(piece);
  piece.rot += Math.PI / 4;
  const after = layout.center(piece);
  piece.x += before.x - after.x;
  piece.y += before.y - after.y;
  piece.ver++;
  sound.tick();
  commit();
});

$('remove').addEventListener('click', () => {
  const piece = layout.get(selectedId);
  if (!piece) return;
  pushUndo();
  removePiece(piece);
  commit();
});

const dialog = $('dialog');
const closeDialog = () => { dialog.hidden = true; };
$('clear').addEventListener('click', () => { sound.unlock(); sound.tick(); dialog.hidden = false; $('startLoop').focus(); });
$('keep').addEventListener('click', closeDialog);
dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });
$('startLoop').addEventListener('click', () => {
  pushUndo();
  starterLoop(layout, upright());
  active = null;
  selectedId = null;
  lastEngine = null;
  commit();
  fit();
  sound.cheer();
  closeDialog();
});
$('startEmpty').addEventListener('click', () => {
  pushUndo();
  layout.clear();
  active = null;
  selectedId = null;
  commit();
  fit();
  sound.pop();
  closeDialog();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDialog();
  if (e.key === ' ' && e.target === document.body) { e.preventDefault(); setRunning(!running); }
});

// --- the frame loop ------------------------------------------------------------

function stepTrain(dt) {
  if (!train) return;
  train.update(dt, running ? (fast ? FAST : SLOW) : 0);
  for (const ev of train.events) {
    if (ev === 'station') sound.bell();
    else if (ev === 'depart') sound.whistle();
    else if (ev === 'bump') sound.bump();
  }
  train.events.length = 0;
}

function stepParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'star') { p.vx *= 0.95; p.vy = p.vy * 0.95 + 160 * dt; }
  }
  particles = particles.filter((p) => p.life > 0);
}

function placeTools() {
  const piece = layout.get(selectedId);
  if (!piece || pieceTools.hidden) return;
  const T = TYPES[piece.type];
  const c = layout.center(piece);
  const s = toScreen(c.x, c.y);
  const w = pieceTools.offsetWidth, h = pieceTools.offsetHeight;
  const reach = Math.min(T.radius, 110) * cam.z + 14;
  let y = s.y - reach - h;
  if (y < TOP_INSET) y = s.y + reach;
  y = Math.min(Math.max(y, 8), vh - trayH - h - 8);
  const x = Math.min(Math.max(s.x - w / 2, 8), vw - w - 8);
  pieceTools.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function render() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);
  const a = toWorld(0, 0), b = toWorld(vw, vh);
  draw.drawMat(ctx, a.x - 2, a.y - 2, b.x + 2, b.y + 2);

  const seen = layout.pieces.filter((p) => {
    const T = TYPES[p.type];
    const c = layout.center(p);
    return c.x + T.radius > a.x && c.x - T.radius < b.x && c.y + T.radius > a.y && c.y - T.radius < b.y;
  });
  const down = seen.filter((p) => !p.floating);
  const held = seen.filter((p) => p.floating);

  const poses = train ? train.carPoses() : null;
  if (poses) lastEngine = { x: poses[0].x, y: poses[0].y, h: poses[0].h };
  const sel = layout.get(selectedId);
  const glow = (list) => { if (sel && !sel.floating && list.includes(sel)) draw.drawGlow(ctx, sel); };

  // Painted from the mat upwards, one level at a time, so that a train on the
  // ground passes under a bridge and a train on the bridge passes over it.
  for (const p of down) draw.drawGround(ctx, p);
  for (let level = 0; level <= MAX_LEVEL; level++) {
    const flat = down.filter((p) => p.level === level && !TYPES[p.type].ramp);
    const ramps = down.filter((p) => p.level === level && TYPES[p.type].ramp);
    const cars = poses ? poses.filter((c) => Math.min(MAX_LEVEL, Math.round(c.alt)) === level) : [];
    if (!flat.length && !ramps.length && !cars.length) continue;

    glow(flat);
    for (const p of flat) draw.drawShadow(ctx, p);
    for (const p of flat) draw.drawBody(ctx, p);

    // A car on this level may be passing beneath the high end of a ramp.
    const beneath = cars.filter((c) => ramps.some((r) => {
      if (c.seg && c.seg.pid === r.id) return false;
      const l = layout.toLocal(r, c.x, c.y);
      return l.x > 0 && l.x < LONG && Math.abs(l.y) < W / 2 + 14 && rampRise(TYPES[r.type], l.x / LONG) > 0.55;
    }));
    if (beneath.length) draw.drawTrain(ctx, beneath);

    glow(ramps);
    for (const p of ramps) draw.drawShadow(ctx, p);
    for (const p of ramps) draw.drawBody(ctx, p);
    for (const j of layout.jointList || []) if (j.a.level === level) draw.drawJoint(ctx, j);

    const above = cars.filter((c) => !beneath.includes(c));
    if (above.length) draw.drawTrain(ctx, above);
    for (const p of flat) draw.drawOver(ctx, p);
  }

  markers = [];
  for (const o of layout.open || []) {
    const isActive = !!active && active.pid === o.pid && active.ci === o.ci;
    const m = draw.drawOpenEnd(ctx, o, isActive, time, cam.z);
    markers.push({ x: m.x, y: m.y, pid: o.pid, ci: o.ci });
  }
  draw.drawParticles(ctx, particles);

  const lifted = held.map((piece) => ({ piece, snapped: !!(gesture && gesture.move && gesture.move.snapped) }));
  if (ghost && !ghost.hidden) lifted.push({ piece: { id: 0, state: 0, ...ghost }, snapped: ghost.snapped });
  for (const { piece, snapped } of lifted) {
    if (snapped) draw.drawGlow(ctx, piece, 'rgba(255, 221, 87, 0.8)');
    ctx.globalAlpha = 0.95;
    draw.drawGround(ctx, piece);
    draw.drawShadow(ctx, piece, 3);
    draw.drawBody(ctx, piece);
    draw.drawOver(ctx, piece);
    ctx.globalAlpha = 1;
  }
  return poses;
}

let lastFrame = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  time += dt;

  if (camTo) {
    const k = Math.min(1, dt * 7);
    cam.x += (camTo.x - cam.x) * k;
    cam.y += (camTo.y - cam.y) * k;
    cam.z += (camTo.z - cam.z) * k;
    if (Math.abs(camTo.x - cam.x) + Math.abs(camTo.y - cam.y) < 0.5 && Math.abs(camTo.z - cam.z) < 0.002) {
      Object.assign(cam, camTo);
      camTo = null;
    }
  }

  stepTrain(dt);
  stepParticles(dt);
  const poses = render();
  placeTools();

  // Chuffs and smoke keep time with the wheels.
  if (train && poses && train.speed > 8) {
    chuffRun += train.speed * dt;
    if (chuffRun > 44) {
      chuffRun = 0;
      chuffBeat++;
      for (const car of poses) {
        if (!CARS[car.car.kind].steam) continue;
        const piece = car.seg && !car.seg.gap ? layout.get(car.seg.pid) : null;
        if (piece && piece.type === 'tunnel') continue;
        puff(car.x + Math.cos(car.h) * 20, car.y + Math.sin(car.h) * 20);
      }
      sound.chuff(chuffBeat % 4 === 0);
    }
  }
  requestAnimationFrame(frame);
}

// --- start ---------------------------------------------------------------------

function start(hot) {
  let saved = hot && hot.layout ? hot : null;
  if (!saved) {
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { saved = null; }
  }
  if (!saved || !layout.load(saved.layout)) starterLoop(layout, upright());
  if (saved) {
    if (Array.isArray(saved.cars)) {
      const cars = saved.cars.filter((k) => CARS[k]).slice(0, MAX_CARS);
      if (cars.length) trainCars = cars;
    }
    fast = !!saved.fast;
    muted = !!saved.muted;
    sound.setMuted(muted);
    $('speed').setAttribute('aria-pressed', String(fast));
    $('sound').setAttribute('aria-pressed', String(!muted));
  }
  buildTray();
  buildCarTray();
  buildStrip();
  resize();
  commit();
  fit(false);
  // Re-measure whenever the screen changes, and a few times after launch, since
  // an installed app can settle on its real size a moment late.
  const remeasure = () => {
    const w = vw, h = vh;
    resize();
    if (w !== vw || h !== vh) fit(false);
  };
  window.addEventListener('resize', remeasure);
  window.addEventListener('orientationchange', remeasure);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', remeasure);
  for (const ms of [300, 1000, 2500]) setTimeout(remeasure, ms);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize).catch(() => {});
  requestAnimationFrame((t) => { lastFrame = t; frame(t); });
}

const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(snapshot);
if (hot && hot.ready) hot.ready((data) => start(data || {}));
else start((hot && hot.data) || {});

// Offline play when the game is hosted as its own site (not inside another page).
const secure = location.protocol === 'https:' || location.hostname === 'localhost';
if ('serviceWorker' in navigator && secure && window.top === window) {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* not allowed here */ }
}

// A small handle for tests and for tinkering from the console.
window.trains = {
  layout, cam, appendPiece, setRunning, fit, setMode,
  get cars() { return trainCars; },
  get train() { return train; },
  get active() { return active; },
};

// All sounds are synthesised, so the game needs no audio files.

let ac = null;
let master = null;
let noiseBuf = null;
let muted = false;

/** Browsers only allow audio after a touch, so call this from input handlers. */
export function unlock() {
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  } catch { /* no sound on this device */ }
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.6;
}

const ready = () => ac && ac.state === 'running' && !muted;

function tone(freq, start, dur, vol, type = 'sine', slideTo = null) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start);
  o.stop(start + dur + 0.05);
}

function noise(start, dur, vol, freq, q = 1, type = 'bandpass') {
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(master);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.05);
}

/** Two wooden pieces clicking together. */
export function clack() {
  if (!ready()) return;
  const t = ac.currentTime;
  noise(t, 0.05, 0.5, 1900, 2);
  tone(210, t, 0.09, 0.35, 'sine', 120);
}

export function pop() {
  if (!ready()) return;
  tone(520, ac.currentTime, 0.12, 0.25, 'sine', 180);
}

export function tick() {
  if (!ready()) return;
  tone(880, ac.currentTime, 0.05, 0.12, 'triangle');
}

/** Toot toot. */
export function whistle() {
  if (!ready()) return;
  const t = ac.currentTime;
  for (const [at, dur] of [[0, 0.22], [0.3, 0.5]]) {
    tone(784, t + at, dur, 0.16, 'triangle');
    tone(988, t + at, dur, 0.12, 'triangle');
    tone(1175, t + at, dur, 0.05, 'sine');
    noise(t + at, dur, 0.05, 2400, 0.7);
  }
}

export function chuff(strong) {
  if (!ready()) return;
  noise(ac.currentTime, strong ? 0.11 : 0.08, strong ? 0.14 : 0.09, strong ? 700 : 950, 0.8, 'lowpass');
}

export function bell() {
  if (!ready()) return;
  const t = ac.currentTime;
  for (const at of [0, 0.32]) {
    tone(1318, t + at, 0.7, 0.16);
    tone(2637, t + at, 0.4, 0.05);
  }
}

export function bump() {
  if (!ready()) return;
  const t = ac.currentTime;
  tone(140, t, 0.16, 0.4, 'sine', 70);
  noise(t, 0.06, 0.2, 500, 1);
}

/** The track joined up into a loop. */
export function cheer() {
  if (!ready()) return;
  const t = ac.currentTime;
  [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.3, 0.16, 'triangle'));
}

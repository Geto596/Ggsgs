import { rnd } from './constants';

let AC: AudioContext | null = null;
let master: GainNode | null = null;
let noiseB: AudioBuffer | null = null;
let muted = false;
let eng: OscillatorNode | null = null;

export function isMuted(): boolean {
  return muted;
}

export function setMuted(v: boolean): void {
  muted = v;
  if (muted) stopEng();
}

export function initAudio(): void {
  if (AC) {
    if (AC.state === 'suspended') {
      AC.resume().catch(() => {});
    }
    return;
  }
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    AC = new AudioCtx();
    master = AC.createGain();
    master.gain.value = 0.55;
    master.connect(AC.destination);
    noiseB = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseB.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    AC = null;
  }
}

function env(g: GainNode, t: number, a: number, peak: number, dec: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function noise(dur: number, freq: number, type: BiquadFilterType, vol: number, q?: number): void {
  if (!AC || !master || !noiseB || muted) return;
  const t = AC.currentTime;
  const s = AC.createBufferSource();
  s.buffer = noiseB;
  const f = AC.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q || 1;
  const g = AC.createGain();
  env(g, t, 0.003, vol, dur);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
  s.stop(t + dur + 0.05);
}

function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number): void {
  if (!AC || !master || muted) return;
  const t = AC.currentTime;
  const o = AC.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = AC.createGain();
  env(g, t, 0.005, vol, dur);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const sfx = {
  alarm: () => {
    tone(900, 700, 0.15, 'square', 0.25);
    setTimeout(() => tone(700, 900, 0.15, 'square', 0.25), 170);
  },
  lock: () => {
    tone(300, 200, 0.05, 'square', 0.2);
    setTimeout(() => tone(520, 420, 0.05, 'square', 0.2), 80);
  },
  door: () => {
    noise(0.35, 500, 'lowpass', 0.8);
    tone(120, 50, 0.25, 'sawtooth', 0.3);
  },
  knock: () => {
    tone(180, 90, 0.08, 'square', 0.3);
    noise(0.05, 400, 'lowpass', 0.4);
  },
  glass: () => {
    noise(0.45, 5200, 'highpass', 0.6);
    tone(2400, 1400, 0.18, 'triangle', 0.15);
  },
  push: () => noise(0.14, 420, 'lowpass', 0.55),
  boom: () => {
    noise(0.7, 500, 'lowpass', 1);
    tone(90, 30, 0.5, 'sine', 0.6);
  },
  step: () => noise(0.04, 700, 'bandpass', 0.07, 2),
  pump: () => {
    noise(0.12, 900, 'bandpass', 0.14, 2);
    tone(220, 260, 0.1, 'sine', 0.08);
  },
  wrench: () => {
    tone(420, 620, 0.08, 'triangle', 0.22);
    setTimeout(() => tone(520, 740, 0.1, 'triangle', 0.2), 90);
    noise(0.08, 1800, 'bandpass', 0.18, 2);
  },
  bite: () => {
    noise(0.1, 1200, 'bandpass', 0.3, 3);
    tone(200, 90, 0.14, 'sawtooth', 0.2);
  },
  pistol: () => {
    noise(0.18, 1800, 'lowpass', 0.9);
    tone(160, 50, 0.12, 'square', 0.22);
  },
  shotgun: () => {
    noise(0.38, 1100, 'lowpass', 1);
    tone(110, 38, 0.28, 'square', 0.32);
  },
  rifle: () => {
    noise(0.08, 2300, 'lowpass', 0.55);
    tone(190, 70, 0.06, 'square', 0.14);
  },
  smg: () => {
    noise(0.06, 2600, 'lowpass', 0.5);
    tone(210, 80, 0.05, 'square', 0.12);
  },
  sniper: () => {
    noise(0.5, 900, 'lowpass', 1);
    tone(140, 30, 0.4, 'sawtooth', 0.35);
  },
  swing: () => noise(0.09, 3000, 'bandpass', 0.16, 2),
  hit: () => {
    tone(140, 55, 0.12, 'sine', 0.5);
    noise(0.06, 600, 'lowpass', 0.3);
  },
  hurt: () => tone(240, 90, 0.2, 'sawtooth', 0.22),
  pick: () => {
    tone(660, 880, 0.08, 'sine', 0.22);
    setTimeout(() => tone(880, 1100, 0.08, 'sine', 0.18), 70);
  },
  empty: () => tone(1200, 900, 0.03, 'square', 0.14),
  reload: () => {
    tone(900, 700, 0.03, 'square', 0.14);
    setTimeout(() => tone(700, 500, 0.04, 'square', 0.16), 220);
  },
  brk: () => {
    noise(0.25, 2500, 'highpass', 0.4);
    tone(400, 100, 0.2, 'triangle', 0.3);
  },
  search: () => noise(0.12, 800, 'bandpass', 0.1, 1),
  turret: () => {
    noise(0.07, 2500, 'bandpass', 0.35, 2);
    tone(320, 110, 0.06, 'sawtooth', 0.16);
  },
  airdrop: () => {
    tone(520, 780, 0.14, 'triangle', 0.25);
    setTimeout(() => tone(780, 1040, 0.22, 'triangle', 0.22), 140);
  },
  pin: () => {
    tone(1400, 900, 0.05, 'triangle', 0.18);
  },
  eat: () => {
    noise(0.06, 1500, 'bandpass', 0.15, 3);
    setTimeout(() => noise(0.06, 1300, 'bandpass', 0.15, 3), 120);
  },
  groan: (v: number) => {
    if (!AC || !master || muted) return;
    const t = AC.currentTime;
    const o = AC.createOscillator();
    const l = AC.createOscillator();
    const lg = AC.createGain();
    const f = AC.createBiquadFilter();
    const g = AC.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(rnd(85, 115), t);
    o.frequency.linearRampToValueAtTime(rnd(55, 75), t + 0.8);
    l.frequency.value = rnd(5, 8);
    lg.gain.value = 8;
    l.connect(lg);
    lg.connect(o.frequency);
    f.type = 'lowpass';
    f.frequency.value = 480;
    env(g, t, 0.15, 0.2 * v, 0.7);
    o.connect(f);
    f.connect(g);
    g.connect(master);
    o.start(t);
    l.start(t);
    o.stop(t + 1);
    l.stop(t + 1);
  },
};

export function startEng(): void {
  if (!AC || !master || muted || eng) return;
  const o = AC.createOscillator();
  const f = AC.createBiquadFilter();
  const g = AC.createGain();
  o.type = 'sawtooth';
  o.frequency.value = 50;
  f.type = 'lowpass';
  f.frequency.value = 380;
  g.gain.value = 0.12;
  o.connect(f);
  f.connect(g);
  g.connect(master);
  o.start();
  eng = o;
}

export function engUpd(sp: number): void {
  if (eng) eng.frequency.value = 45 + sp * 0.45;
}

export function isEngActive(): boolean {
  return eng !== null;
}

export function stopEng(): void {
  if (eng) {
    try {
      eng.stop();
    } catch {
      // ignore
    }
    eng = null;
  }
}

export function vib(ms: number | number[]): void {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // ignore
  }
}

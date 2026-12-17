let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let masterGain: GainNode | null = null;
let engineGain: GainNode | null = null;
let engineOsc: OscillatorNode | null = null;
let engineReady = false;

const MUTE_KEY = "ridge-tanks-mute";
let master = 0.72;
let muted = loadMuted();

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function context(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function output(): GainNode | null {
  const c = context();
  if (!c) return null;
  if (!masterGain) {
    masterGain = c.createGain();
    masterGain.gain.value = muted ? 0 : master;
    masterGain.connect(c.destination);
  }
  return masterGain;
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  const length = Math.floor(c.sampleRate * 0.4);
  noise = c.createBuffer(1, length, c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number): void {
  const c = context();
  const out = output();
  if (!c || !out) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), c.currentTime + dur);
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  o.connect(g);
  g.connect(out);
  o.start();
  o.stop(c.currentTime + dur + 0.02);
}

function burst(dur: number, gain: number, freq: number): void {
  const c = context();
  const out = output();
  if (!c || !out) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(out);
  src.start();
  src.stop(c.currentTime + dur + 0.02);
}

export function unlockAudio(): void {
  context();
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore private mode */
  }
  if (masterGain) masterGain.gain.value = muted ? 0 : master;
  return muted;
}

/** level is 0 at rest and 1 at that tank's top speed. */
export function setEngine(level: number): void {
  const c = context();
  const out = output();
  if (!c || !out || c.state !== "running") return;
  const amount = Math.max(0, Math.min(1, level));
  if (!engineReady) {
    engineOsc = c.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.value = 38;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 160;
    engineGain = c.createGain();
    engineGain.gain.value = 0.0001;
    const rumble = c.createBufferSource();
    rumble.buffer = noiseBuffer(c);
    rumble.loop = true;
    const rumbleFilter = c.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 140;
    const rumbleGain = c.createGain();
    rumbleGain.gain.value = 0.22;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(engineGain);
    engineGain.connect(out);
    engineOsc.start();
    rumble.start();
    engineReady = true;
  }
  const now = c.currentTime;
  engineGain!.gain.cancelScheduledValues(now);
  engineGain!.gain.linearRampToValueAtTime(0.01 + amount * 0.035, now + 0.09);
  engineOsc!.frequency.cancelScheduledValues(now);
  engineOsc!.frequency.linearRampToValueAtTime(34 + amount * 26, now + 0.09);
}

export function playFire(heavy: boolean): void {
  tone(heavy ? 90 : 120, 0.18, "triangle", 0.1, 48);
  burst(0.16, heavy ? 0.18 : 0.13, heavy ? 420 : 700);
}

export function playPen(): void {
  tone(520, 0.1, "square", 0.045, 180);
  burst(0.1, 0.09, 1600);
}

export function playBounce(): void {
  tone(980, 0.08, "sine", 0.055, 1600);
  tone(1460, 0.1, "sine", 0.035, 640);
}

export function playBlock(): void {
  tone(160, 0.11, "triangle", 0.05, 70);
  burst(0.1, 0.07, 280);
}

export function playDeath(): void {
  tone(70, 0.45, "sawtooth", 0.07, 30);
  burst(0.35, 0.16, 240);
}

export function playReady(): void {
  tone(740, 0.05, "sine", 0.035, 980);
}

export function playCoverHit(): void {
  tone(150, 0.07, "triangle", 0.04, 70);
  burst(0.09, 0.07, 480);
}

export function closeAudio(): void {
  try { engineOsc?.stop(); } catch { /* already stopped */ }
  const closing = ctx;
  ctx = null;
  noise = null;
  masterGain = null;
  engineGain = null;
  engineOsc = null;
  engineReady = false;
  if (closing) void closing.close();
}

export function playCoverBreak(): void {
  tone(80, 0.24, "sawtooth", 0.05, 36);
  burst(0.28, 0.14, 200);
}

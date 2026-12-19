/**
 * Sonidos del juego, sintetizados con Web Audio (no hay archivos de audio).
 *
 * - Se pueden apagar con el botón del parlante; la preferencia queda en localStorage.
 * - El navegador solo deja sonar después de que la persona toca algo: el audio se
 *   "desbloquea" en el primer toque o tecla (unlockOnFirstGesture).
 * - Si el navegador no tiene Web Audio, todo esto no hace nada.
 */

import { MAX_SCORE } from '@/config';
import { levelDiveMs } from '@/lib/dive';

const KEY = 'loraro:sound:v1';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let enabled: boolean | null = null;
const listeners = new Set<() => void>();

/* ───────────── preferencia (prendido / apagado) ───────────── */

export function isSoundOn(): boolean {
  if (enabled === null) {
    try {
      enabled = window.localStorage.getItem(KEY) !== 'off';
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setSoundOn(on: boolean): void {
  enabled = on;
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* modo privado: queda solo en memoria */
  }
  listeners.forEach((l) => l());
  if (on) sfx.click();
  else void ctx?.suspend();
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* ───────────── motor ───────────── */

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !isSoundOn()) return null;
  if (!ctx) {
    const AC =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(comp);
    comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

/** iOS y Chrome exigen un toque antes de sonar: arrancamos el audio en el primero. */
export function unlockOnFirstGesture(): () => void {
  const unlock = () => {
    const c = audio();
    if (!c) return;
    // Un buffer mudo termina de destrabar Safari en iPhone.
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start();
    off();
  };
  const off = () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return off;
}

function noise(c: AudioContext): AudioBuffer {
  if (!noiseBuffer) {
    noiseBuffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

interface ToneOpts {
  f: number;
  /** Frecuencia final (glissando). */
  to?: number;
  at?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  detune?: number;
}

function tone(c: AudioContext, { f, to, at = 0, dur, type = 'sine', vol = 0.2, attack = 0.005, detune = 0 }: ToneOpts) {
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(f, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out!);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

interface NoiseOpts {
  at?: number;
  dur: number;
  vol?: number;
  filter?: BiquadFilterType;
  f: number;
  to?: number;
  q?: number;
  attack?: number;
}

function hiss(c: AudioContext, { at = 0, dur, vol = 0.2, filter = 'lowpass', f, to, q = 1, attack = 0.005 }: NoiseOpts) {
  const t0 = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noise(c);
  src.loop = true;
  const bq = c.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(f, t0);
  if (to) bq.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bq).connect(g).connect(out!);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.05);
}

/** Corre un sonido sin que un error de audio rompa el juego. */
function play(fn: (c: AudioContext) => void) {
  const c = audio();
  if (!c || !out) return;
  try {
    fn(c);
  } catch {
    /* sin sonido, sigue el juego */
  }
}

/** Golpe de pico contra la piedra. */
function clink(c: AudioContext, at: number, vol = 0.12) {
  tone(c, { f: 2350, at, dur: 0.09, type: 'triangle', vol });
  tone(c, { f: 3720, at, dur: 0.06, type: 'sine', vol: vol * 0.6 });
  hiss(c, { at, dur: 0.05, f: 3000, filter: 'bandpass', q: 3, vol: vol * 0.8 });
}

/**
 * La caída de la mina (desde ¡Algo brilla! para arriba): viento que baja
 * mientras dura la bajada de la escena y un golpe sordo al llegar.
 */
function fall(c: AudioContext, level: number) {
  if (level < 3) return;
  const dur = levelDiveMs(level) / 1000;
  const vol = [0, 0, 0, 0.05, 0.09, 0.13, 0.17][level] ?? 0.17;
  hiss(c, { at: 0.05, dur, f: 2600, to: 220, filter: 'bandpass', q: 0.9, vol, attack: dur * 0.45 });
  tone(c, { f: 60, to: 34, at: 0.05, dur, type: 'sawtooth', vol: vol * 0.25, attack: dur * 0.4 });
  if (level < 4) return;
  const land = Math.max(0.2, dur - 0.16);
  tone(c, { f: 130, to: 38, at: land, dur: 0.55, vol: vol * 2.2 });
  hiss(c, { at: land, dur: 0.4, f: 700, to: 110, vol: vol * 1.6 });
}

/** La recompensa de cada nivel, después del taladro. */
function reward(c: AudioContext, level: number, at: number) {
  switch (level) {
    case 1: // Puro barro: un plop
      tone(c, { f: 320, to: 90, at, dur: 0.22, vol: 0.28 });
      hiss(c, { at, dur: 0.12, f: 500, vol: 0.08 });
      break;
    case 2: // Piedra nomás: un toc seco
      hiss(c, { at, dur: 0.09, f: 1600, filter: 'bandpass', q: 6, vol: 0.25 });
      tone(c, { f: 760, to: 600, at, dur: 0.12, type: 'triangle', vol: 0.18 });
      break;
    case 3: // ¡Algo brilla!: dos destellos
      [1568, 2093].forEach((f, i) => tone(c, { f, at: at + i * 0.08, dur: 0.35, vol: 0.13 }));
      break;
    case 4: // ¡Cristal!: campanita
      [1319, 1760, 2637].forEach((f, i) => tone(c, { f, at: at + i * 0.07, dur: 0.7, vol: 0.12, detune: i * 4 }));
      break;
    case 5: // ¡Oro!: monedas y acorde
      for (let i = 0; i < 6; i++) tone(c, { f: i % 2 ? 3136 : 2637, at: at + i * 0.045, dur: 0.12, type: 'triangle', vol: 0.07 });
      [1047, 1319, 1568].forEach((f) => tone(c, { f, at: at + 0.25, dur: 0.8, vol: 0.09 }));
      break;
    case 6: // ¡Lo raro!: arpegio mágico con brillo
      [1047, 1319, 1568, 2093, 2637].forEach((f, i) =>
        tone(c, { f, at: at + i * 0.07, dur: 0.8, vol: 0.11, detune: (i % 2 ? 1 : -1) * 6 }),
      );
      hiss(c, { at: at + 0.1, dur: 0.9, f: 7000, filter: 'highpass', vol: 0.05, attack: 0.2 });
      break;
  }
}

export const sfx = {
  /** Botón o confirmación. */
  click() {
    play((c) => tone(c, { f: 720, dur: 0.05, type: 'triangle', vol: 0.08 }));
  },

  /** Aparece una pregunta nueva: el ascensor llega. */
  question() {
    play((c) => {
      tone(c, { f: 660, dur: 0.14, vol: 0.1 });
      tone(c, { f: 990, at: 0.1, dur: 0.22, vol: 0.09 });
    });
  },

  /** Último tramo de la mecha: un tic por segundo. */
  tick(seconds: number) {
    play((c) => {
      const f = seconds <= 2 ? 1500 : 1150;
      tone(c, { f, dur: 0.045, type: 'square', vol: 0.05 });
      hiss(c, { dur: 0.04, f: 5000, filter: 'highpass', vol: 0.05 });
    });
  },

  /** No está en la lista: el pico pega en la roca y no sale nada. */
  miss() {
    play((c) => {
      tone(c, { f: 190, to: 95, dur: 0.22, type: 'triangle', vol: 0.3 });
      hiss(c, { dur: 0.12, f: 420, vol: 0.14 });
      tone(c, { f: 150, to: 80, at: 0.11, dur: 0.18, type: 'triangle', vol: 0.18 });
    });
  },

  /** «¿Quisiste decir…?»: un «¿eh?» que sube. */
  suggest() {
    play((c) => {
      tone(c, { f: 440, to: 494, dur: 0.12, vol: 0.12 });
      tone(c, { f: 523, to: 698, at: 0.11, dur: 0.2, vol: 0.12 });
    });
  },

  /** Respuesta aceptada: taladro, golpes de pico y la recompensa del nivel. */
  dig(level: number) {
    play((c) => {
      hiss(c, { dur: 0.55, f: 160, to: 420, filter: 'bandpass', q: 1.5, vol: 0.22, attack: 0.04 });
      tone(c, { f: 70, to: 110, dur: 0.5, type: 'sawtooth', vol: 0.05, attack: 0.04 });
      clink(c, 0.12);
      clink(c, 0.32, 0.1);
      reward(c, level, 0.5);
      fall(c, level);
    });
  },

  /** Se apagó la mecha: explosión. */
  boom() {
    play((c) => {
      hiss(c, { dur: 1.0, f: 1400, to: 90, vol: 0.45 });
      tone(c, { f: 95, to: 38, dur: 0.7, vol: 0.4 });
    });
  },

  /** Pasar de pregunta: un soplido. */
  pass() {
    play((c) => hiss(c, { dur: 0.28, f: 500, to: 2400, filter: 'bandpass', q: 1.2, vol: 0.12, attack: 0.05 }));
  },

  /** Fin de la excavación: fanfarria más larga cuanto más hondo. */
  fanfare(score: number) {
    play((c) => {
      const notes = [523, 659, 784, 1047];
      if (score >= MAX_SCORE * 0.3) notes.push(1319);
      if (score >= MAX_SCORE * 0.6) notes.push(1568, 2093);
      notes.forEach((f, i) => {
        const last = i === notes.length - 1;
        tone(c, { f, at: i * 0.11, dur: last ? 0.9 : 0.2, type: 'triangle', vol: 0.12 });
        if (last) tone(c, { f: f / 2, at: i * 0.11, dur: 0.9, vol: 0.08 });
      });
    });
  },
};

/** El sonido que corresponde a cómo se cerró una pregunta. */
export function resultSound(r: { points: number; level: number; timedOut: boolean; raw: string; valid: boolean }) {
  if (r.points > 0) sfx.dig(r.level);
  else if (r.timedOut) sfx.boom();
  else if (!r.raw && !r.valid) sfx.pass();
  else sfx.miss();
}

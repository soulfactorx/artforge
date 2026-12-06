// 효과음: 녹음 파일 없이 Web Audio로 그 자리에서 합성합니다(저작권 걱정 없음, 용량 0).
export const SOUND_IDS = ['slash', 'claw', 'punch', 'magic', 'fire', 'ice', 'heal', 'shadow', 'light', 'metal', 'summon', 'boom', 'none'] as const;
export type SoundId = (typeof SOUND_IDS)[number];
export type UiSound = 'play' | 'death' | 'turn' | 'win' | 'lose' | 'hurt';

export const SOUND_LABEL: Record<SoundId, string> = {
  slash: '베기(휙)',
  claw: '할퀴기(촥촥)',
  punch: '타격(퍽)',
  magic: '마법(반짝 상승음)',
  fire: '불길(화르륵)',
  ice: '얼음(쨍)',
  heal: '치유(포근한 화음)',
  shadow: '어둠(웅웅)',
  light: '빛(맑은 종소리)',
  metal: '금속(챙)',
  summon: '소환(솟아오름)',
  boom: '폭발(쿵)',
  none: '소리 없음',
};

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

function ac(): AudioContext | null {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(c: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}

function env(c: AudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(c: AudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.005) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(env(c, out, t, peak, attack, dur));
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

function hiss(c: AudioContext, out: AudioNode, t: number, filter: BiquadFilterType, f0: number, f1: number, dur: number, peak: number, q = 1, attack = 0.005) {
  const n = noise(c);
  const f = c.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  n.connect(f);
  f.connect(env(c, out, t, peak, attack, dur));
  n.start(t, Math.random() * 0.5);
  n.stop(t + attack + dur + 0.05);
}

export function playSound(id: SoundId | UiSound, volume: number) {
  if (id === 'none' || volume <= 0) return;
  const c = ac();
  if (!c) return;
  const out = c.createGain();
  out.gain.value = Math.min(1, volume) * 0.9;
  out.connect(c.destination);
  const t = c.currentTime + 0.01;
  switch (id) {
    case 'slash':
      hiss(c, out, t, 'bandpass', 1800, 6000, 0.16, 0.9, 2);
      tone(c, out, t + 0.05, 'triangle', 900, 300, 0.12, 0.15);
      break;
    case 'claw':
      for (let i = 0; i < 3; i++) hiss(c, out, t + i * 0.055, 'highpass', 2500, 1200, 0.07, 0.6, 1.5);
      break;
    case 'punch':
      tone(c, out, t, 'sine', 160, 50, 0.18, 1);
      hiss(c, out, t, 'lowpass', 1500, 300, 0.08, 0.6);
      break;
    case 'magic':
      [660, 880, 1100, 1320].forEach((f, i) => tone(c, out, t + i * 0.05, 'sine', f, f * 1.01, 0.22, 0.25));
      break;
    case 'fire':
      hiss(c, out, t, 'lowpass', 600, 2400, 0.45, 0.8, 0.7, 0.04);
      tone(c, out, t, 'sawtooth', 90, 60, 0.35, 0.12);
      break;
    case 'ice':
      [1568, 2093, 2637].forEach((f, i) => tone(c, out, t + i * 0.03, 'triangle', f, f, 0.35, 0.18));
      hiss(c, out, t, 'highpass', 5000, 7000, 0.12, 0.3);
      break;
    case 'heal':
      [523, 659, 784].forEach((f, i) => tone(c, out, t + i * 0.07, 'sine', f, f, 0.5, 0.18, 0.03));
      break;
    case 'shadow':
      tone(c, out, t, 'sawtooth', 110, 55, 0.5, 0.25, 0.05);
      hiss(c, out, t, 'lowpass', 400, 150, 0.5, 0.4, 1, 0.05);
      break;
    case 'light':
      [1046, 1318, 1568, 2093].forEach((f, i) => tone(c, out, t + i * 0.04, 'sine', f, f, 0.6, 0.15, 0.01));
      break;
    case 'metal':
      [523, 1250, 2150, 3300].forEach((f) => tone(c, out, t, 'square', f, f * 0.98, 0.25, 0.06));
      hiss(c, out, t, 'bandpass', 4000, 3000, 0.05, 0.4, 3);
      break;
    case 'summon':
      tone(c, out, t, 'triangle', 220, 880, 0.3, 0.35, 0.02);
      hiss(c, out, t, 'bandpass', 500, 3000, 0.3, 0.25, 1, 0.05);
      break;
    case 'boom':
      tone(c, out, t, 'sine', 120, 30, 0.6, 1);
      hiss(c, out, t, 'lowpass', 2000, 100, 0.5, 0.9);
      break;
    case 'play':
      hiss(c, out, t, 'bandpass', 800, 2500, 0.12, 0.35, 1.2);
      break;
    case 'death':
      tone(c, out, t, 'triangle', 440, 110, 0.35, 0.3);
      hiss(c, out, t, 'lowpass', 1200, 200, 0.3, 0.3);
      break;
    case 'hurt':
      tone(c, out, t, 'square', 200, 120, 0.15, 0.25);
      break;
    case 'turn':
      tone(c, out, t, 'sine', 740, 740, 0.08, 0.2);
      tone(c, out, t + 0.09, 'sine', 988, 988, 0.12, 0.2);
      break;
    case 'win':
      [523, 659, 784, 1046].forEach((f, i) => tone(c, out, t + i * 0.12, 'triangle', f, f, 0.3, 0.3));
      break;
    case 'lose':
      [392, 330, 262].forEach((f, i) => tone(c, out, t + i * 0.18, 'triangle', f, f * 0.97, 0.35, 0.3));
      break;
  }
}

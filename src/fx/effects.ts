// 배틀 이펙트: 화면 전체를 덮는 캔버스 하나에 파티클을 그립니다(그림 파일 없음).
export const EFFECT_IDS = ['slash', 'claw', 'impact', 'magic', 'fire', 'ice', 'heal', 'shadow', 'light', 'sparkle', 'quake', 'none'] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

export const EFFECT_LABEL: Record<EffectId, string> = {
  slash: '베기 궤적',
  claw: '세 줄 할퀴기',
  impact: '충격파',
  magic: '마법 별빛',
  fire: '불꽃 폭발',
  ice: '얼음 파편',
  heal: '초록 치유',
  shadow: '어둠 연기',
  light: '빛줄기',
  sparkle: '반짝임',
  quake: '대지 진동',
  none: '이펙트 없음',
};

type Kind = 'dot' | 'line' | 'plus' | 'ring' | 'arc' | 'star' | 'smoke';
interface P {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  angle: number;
  spin: number;
  len: number;
}

let canvas: HTMLCanvasElement | null = null;
let g: CanvasRenderingContext2D | null = null;
const parts: P[] = [];
let running = false;
let last = 0;

export function attachFxCanvas(c: HTMLCanvasElement | null) {
  canvas = c;
  g = c?.getContext('2d') ?? null;
  resize();
}

function resize() {
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  g?.setTransform(dpr, 0, 0, dpr, 0, 0);
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function add(p: Partial<P> & { x: number; y: number }) {
  parts.push({ kind: 'dot', vx: 0, vy: 0, g: 0, life: 0, max: 0.5, size: 3, grow: 0, color: '#fff', angle: 0, spin: 0, len: 10, ...p });
}

function loop(t: number) {
  if (!g || !canvas) {
    running = false;
    return;
  }
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  g.clearRect(0, 0, innerWidth, innerHeight);
  g.globalCompositeOperation = 'lighter';
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.max) {
      parts.splice(i, 1);
      continue;
    }
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    p.size += p.grow * dt;
    const k = 1 - p.life / p.max;
    g.globalAlpha = Math.max(0, Math.min(1, k * 1.2));
    g.strokeStyle = g.fillStyle = p.color;
    switch (p.kind) {
      case 'dot':
        g.beginPath();
        g.arc(p.x, p.y, Math.max(0.3, p.size * (0.4 + 0.6 * k)), 0, Math.PI * 2);
        g.fill();
        break;
      case 'smoke':
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = k * 0.5;
        g.beginPath();
        g.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
        g.fill();
        g.globalCompositeOperation = 'lighter';
        break;
      case 'line': {
        const dx = Math.cos(p.angle) * p.len * (0.5 + k);
        const dy = Math.sin(p.angle) * p.len * (0.5 + k);
        g.lineWidth = Math.max(0.5, p.size * k);
        g.beginPath();
        g.moveTo(p.x - dx / 2, p.y - dy / 2);
        g.lineTo(p.x + dx / 2, p.y + dy / 2);
        g.stroke();
        break;
      }
      case 'plus':
        g.lineWidth = p.size / 2.5;
        g.beginPath();
        g.moveTo(p.x - p.size, p.y);
        g.lineTo(p.x + p.size, p.y);
        g.moveTo(p.x, p.y - p.size);
        g.lineTo(p.x, p.y + p.size);
        g.stroke();
        break;
      case 'ring':
        g.lineWidth = Math.max(0.5, 4 * k);
        g.beginPath();
        g.arc(p.x, p.y, Math.max(0.5, p.size), 0, Math.PI * 2);
        g.stroke();
        break;
      case 'arc': {
        // 베기 궤적: 진행에 따라 그려지는 굵은 호
        const prog = Math.min(1, p.life / (p.max * 0.45));
        g.lineWidth = p.len * k;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(p.x, p.y, p.size, p.angle, p.angle + 1.9 * prog);
        g.stroke();
        break;
      }
      case 'star': {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.angle);
        g.beginPath();
        for (let j = 0; j < 8; j++) {
          const r = j % 2 ? p.size * 0.35 : p.size;
          g.lineTo(Math.cos((j * Math.PI) / 4) * r, Math.sin((j * Math.PI) / 4) * r);
        }
        g.closePath();
        g.fill();
        g.restore();
        break;
      }
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  if (parts.length) requestAnimationFrame(loop);
  else {
    running = false;
    g.clearRect(0, 0, innerWidth, innerHeight);
  }
}

function kick() {
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }
}

/** 이펙트 하나를 (x, y)에 터뜨립니다. power 0.5~2 */
export function burst(id: EffectId, x: number, y: number, color = '#ffd27a', power = 1) {
  if (id === 'none' || !canvas) return;
  const n = (k: number) => Math.max(1, Math.round(k * power));
  switch (id) {
    case 'slash': {
      const a = rnd(-2.6, -2.2);
      add({ kind: 'arc', x, y, size: 34 * power, angle: a, len: 7, max: 0.32, color: '#ffffff' });
      add({ kind: 'arc', x, y, size: 28 * power, angle: a + 0.2, len: 4, max: 0.36, color });
      for (let i = 0; i < n(14); i++) {
        const an = rnd(-0.5, 0.5) + Math.PI * 0.25;
        const sp = rnd(120, 380);
        add({ kind: 'line', x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, size: 2, len: 12, angle: an, max: rnd(0.2, 0.4), color });
      }
      break;
    }
    case 'claw':
      for (let k = -1; k <= 1; k++)
        add({ kind: 'line', x: x + k * 14 * power, y, vx: 0, vy: 0, angle: 1.15, len: 70 * power, size: 5, max: 0.35, color: k ? color : '#ffffff' });
      for (let i = 0; i < n(10); i++) add({ kind: 'dot', x, y, vx: rnd(-200, 200), vy: rnd(-220, 60), g: 600, size: rnd(1.5, 3), max: rnd(0.3, 0.6), color });
      break;
    case 'impact':
      add({ kind: 'ring', x, y, size: 6, grow: 260 * power, max: 0.32, color: '#ffffff' });
      for (let i = 0; i < n(16); i++) {
        const an = rnd(0, Math.PI * 2);
        const sp = rnd(150, 360);
        add({ kind: 'line', x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, angle: an, len: 10, size: 2.5, max: rnd(0.2, 0.4), color });
      }
      break;
    case 'magic':
      for (let i = 0; i < n(18); i++) {
        const an = rnd(0, Math.PI * 2);
        const r = rnd(4, 30);
        add({ kind: 'star', x: x + Math.cos(an) * r, y: y + Math.sin(an) * r, vx: Math.cos(an) * 40, vy: rnd(-120, -30), size: rnd(3, 7), spin: rnd(-6, 6), max: rnd(0.5, 0.9), color: i % 3 ? color : '#ffffff' });
      }
      add({ kind: 'ring', x, y, size: 10, grow: 120, max: 0.5, color });
      break;
    case 'fire':
      for (let i = 0; i < n(30); i++) {
        const an = rnd(0, Math.PI * 2);
        const sp = rnd(30, 200);
        add({ kind: 'dot', x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp - 80, g: -200, size: rnd(3, 8), grow: -6, max: rnd(0.35, 0.8), color: ['#ffef9a', '#ffb347', '#ff6a2a', '#e8371c'][i % 4] });
      }
      add({ kind: 'ring', x, y, size: 8, grow: 200 * power, max: 0.3, color: '#ff8a3c' });
      break;
    case 'ice':
      for (let i = 0; i < n(14); i++) {
        const an = rnd(0, Math.PI * 2);
        const sp = rnd(80, 260);
        add({ kind: 'line', x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, g: 300, angle: an, len: rnd(8, 18), size: 3, max: rnd(0.4, 0.7), color: i % 2 ? '#bfefff' : '#ffffff' });
      }
      add({ kind: 'ring', x, y, size: 10, grow: 140, max: 0.45, color: '#8fdcff' });
      break;
    case 'heal':
      for (let i = 0; i < n(12); i++) add({ kind: 'plus', x: x + rnd(-30, 30), y: y + rnd(-10, 25), vy: rnd(-90, -40), size: rnd(4, 7), max: rnd(0.6, 1), color: i % 3 ? '#7dffa0' : '#ffffff' });
      add({ kind: 'ring', x, y, size: 30, grow: -30, max: 0.6, color: '#7dffa0' });
      break;
    case 'shadow':
      for (let i = 0; i < n(14); i++) add({ kind: 'smoke', x: x + rnd(-15, 15), y: y + rnd(-15, 15), vx: rnd(-50, 50), vy: rnd(-50, 20), size: rnd(8, 16), grow: 30, max: rnd(0.5, 0.9), color: i % 2 ? '#3b1f5c' : '#6a3fa0' });
      for (let i = 0; i < n(8); i++) add({ kind: 'dot', x, y, vx: rnd(-160, 160), vy: rnd(-160, 160), size: 2, max: 0.4, color: '#c07bff' });
      break;
    case 'light':
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * Math.PI * 2;
        add({ kind: 'line', x: x + Math.cos(an) * 30, y: y + Math.sin(an) * 30, angle: an, len: 50 * power, size: 4, max: 0.45, color: i % 2 ? '#fff6c8' : '#ffffff' });
      }
      add({ kind: 'dot', x, y, size: 26 * power, max: 0.35, color: '#fff3b0' });
      break;
    case 'sparkle':
      for (let i = 0; i < n(12); i++) add({ kind: 'star', x: x + rnd(-40, 40), y: y + rnd(-50, 50), size: rnd(2, 5), spin: rnd(-4, 4), max: rnd(0.4, 0.8), color: i % 2 ? color : '#ffffff' });
      break;
    case 'quake':
      for (let k = 0; k < 3; k++) add({ kind: 'ring', x, y, size: 10 + k * 14, grow: 300 * power, max: 0.45 + k * 0.08, color: k ? color : '#ffffff' });
      for (let i = 0; i < n(18); i++) add({ kind: 'dot', x: x + rnd(-40, 40), y, vx: rnd(-120, 120), vy: rnd(-320, -120), g: 900, size: rnd(2, 5), max: rnd(0.5, 0.9), color: '#b79a77' });
      break;
  }
  kick();
}

/** 떠오르는 숫자(피해·회복) */
export function floatText(x: number, y: number, text: string, cls: 'dmg' | 'heal' | 'big') {
  const el = document.createElement('div');
  el.className = `float-text ${cls}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

export function shake(el: Element | null, power = 1) {
  if (!el) return;
  const d = 6 * power;
  el.animate(
    [
      { transform: 'translate(0,0)' },
      { transform: `translate(${-d}px, ${d / 2}px)` },
      { transform: `translate(${d}px, ${-d / 2}px)` },
      { transform: `translate(${-d / 2}px, ${-d / 3}px)` },
      { transform: `translate(${d / 3}px, ${d / 3}px)` },
      { transform: 'translate(0,0)' },
    ],
    { duration: 280, easing: 'ease-out' },
  );
}

/** 공격자가 대상 쪽으로 튀어 나갔다 돌아오는 움직임. 정점에서 잠깐 멈춤(히트 스톱) */
export function lunge(el: Element | null, to: DOMRect, from: DOMRect, hitstop = 70) {
  if (!el) return 0;
  const dx = (to.left + to.width / 2 - (from.left + from.width / 2)) * 0.55;
  const dy = (to.top + to.height / 2 - (from.top + from.height / 2)) * 0.55;
  const total = 260 + hitstop;
  el.animate(
    [
      { transform: 'translate(0,0) scale(1)', offset: 0 },
      { transform: `translate(${-dx * 0.08}px, ${-dy * 0.08}px) scale(1.05)`, offset: 0.2 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.08)`, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.08)`, offset: 0.45 + hitstop / total },
      { transform: 'translate(0,0) scale(1)', offset: 1 },
    ],
    { duration: total, easing: 'ease-in-out' },
  );
  return total * 0.45; // 맞는 순간(ms)
}

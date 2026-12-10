// SPDX-License-Identifier: AGPL-3.0-or-later
// 주사위 도구(설계서 8.5): 숫자 주사위 d4~d20, 커스텀 면 주사위, 사진 주사위, 속성 주사위.
// 모든 굴림은 게임 상태의 시드 난수로 계산하므로 되돌리기·이어하기·리플레이에서 항상 같은 결과가 나옵니다.
import type { Element } from './types';

export const NUMBER_SIDES = [4, 6, 8, 10, 12, 20] as const;
export type DieSymbol = 'sword' | 'shield' | 'star' | 'blank';
export const DIE_SYMBOLS: DieSymbol[] = ['sword', 'shield', 'star', 'blank'];
export const SYMBOL_LABEL: Record<DieSymbol, string> = { sword: '칼', shield: '방패', star: '별', blank: '빈 면' };
export const SYMBOL_ICON: Record<DieSymbol, string> = { sword: '⚔️', shield: '🛡️', star: '⭐', blank: '◻️' };

export interface DieFace {
  value: number;
  symbol?: DieSymbol;
  element?: Element;
  /** 사진 주사위: 이 면에 쓴 내 카드 */
  cardId?: string;
  emoji?: string;
}

/** 이름 붙인 커스텀 주사위(커스텀 면·사진·속성 주사위) */
export interface CustomDie {
  id: string;
  name: string;
  kind: 'custom' | 'photo' | 'element';
  faces: DieFace[];
}

/** 주사위 항: 숫자 주사위는 면 수, 커스텀 주사위는 id */
export interface DiceTerm {
  die: number | string;
  count: number;
}
export interface DiceSpec {
  terms: DiceTerm[];
  bonus: number;
}

export type ReadMode =
  | { type: 'sum' }
  | { type: 'high' } // 가장 큰 값 하나(유리한 굴림)
  | { type: 'low' } // 가장 작은 값 하나(불리한 굴림)
  | { type: 'count'; min: number } // min 이상 나온 주사위 개수(성공 개수)
  | { type: 'same' } // 같은 눈의 가장 큰 묶음 크기(1=없음, 2=페어, 3=트리플)
  | { type: 'explode' } // 합. 최대값이 나온 주사위는 다시 굴려 더함(주사위마다 최대 3회)
  | { type: 'symbol'; symbol: DieSymbol }; // 그 기호가 나온 면 수
export const READ_TYPES: ReadMode['type'][] = ['sum', 'high', 'low', 'count', 'same', 'explode', 'symbol'];
export const READ_LABEL: Record<ReadMode['type'], string> = {
  sum: '합',
  high: '높은 값(유리)',
  low: '낮은 값(불리)',
  count: '성공 개수',
  same: '같은 눈 묶음(족보)',
  explode: '폭발(최대값이면 더 굴림)',
  symbol: '면 기호 세기',
};

export const MAX_DICE = 10;
const EXPLODE_MAX = 3;

// ───────── 속성 주사위: 속성마다 면 구성이 다름(화염은 칼, 광휘는 별이 많음)
const EL_SYMBOLS: Record<Element, DieSymbol[]> = {
  fire: ['sword', 'sword', 'sword', 'star', 'shield', 'blank'],
  water: ['shield', 'shield', 'sword', 'star', 'blank', 'blank'],
  forest: ['shield', 'sword', 'star', 'star', 'shield', 'blank'],
  light: ['star', 'star', 'star', 'shield', 'sword', 'blank'],
  shadow: ['sword', 'sword', 'blank', 'blank', 'star', 'shield'],
  steel: ['shield', 'shield', 'shield', 'sword', 'blank', 'star'],
  neutral: ['sword', 'shield', 'star', 'blank', 'sword', 'shield'],
};
const EL_NAME: Record<Element, string> = { fire: '화염', water: '해류', forest: '숲', light: '광휘', shadow: '그림자', steel: '강철', neutral: '무색' };
export const ELEMENT_DICE: CustomDie[] = (Object.keys(EL_SYMBOLS) as Element[]).map((el) => ({
  id: `el-${el}`,
  name: `${EL_NAME[el]} 주사위`,
  kind: 'element',
  faces: EL_SYMBOLS[el].map((symbol, i) => ({ value: i + 1, symbol, element: el })),
}));

/** 주사위 id → 정의(규칙에 들어 있는 커스텀 주사위 + 속성 주사위) */
export function dieLookup(custom: CustomDie[] = []): (id: string) => CustomDie | undefined {
  const m = new Map([...ELEMENT_DICE, ...custom].map((d) => [d.id, d]));
  return (id) => m.get(id);
}

// ───────── 표기: "2d6", "1d8+1d4", "1d6+2", "2d[el-fire]"
export function parseDice(text: string): DiceSpec | null {
  const t = text.replace(/\s+/g, '').toLowerCase();
  if (!t || t.length > 60) return null;
  const spec: DiceSpec = { terms: [], bonus: 0 };
  const re = /([+-]?)(?:(\d{0,2})d(\d{1,2}|\[[a-z0-9_-]{1,40}\])|(\d{1,2}))/gy;
  let pos = 0;
  let m: RegExpExecArray | null;
  while (pos < t.length && (m = re.exec(t))) {
    if (pos > 0 && !m[1]) return null;
    pos = re.lastIndex;
    if (m[4] !== undefined) {
      spec.bonus += (m[1] === '-' ? -1 : 1) * Number(m[4]);
      continue;
    }
    if (m[1] === '-') return null;
    const count = m[2] ? Number(m[2]) : 1;
    const die = m[3].startsWith('[') ? m[3].slice(1, -1) : Number(m[3]);
    if (count < 1 || (typeof die === 'number' && !NUMBER_SIDES.includes(die as (typeof NUMBER_SIDES)[number]))) return null;
    spec.terms.push({ die, count });
  }
  if (pos !== t.length) return null;
  if (!spec.terms.length || diceCount(spec) > MAX_DICE || Math.abs(spec.bonus) > 20) return null;
  return spec;
}

export function formatDice(spec: DiceSpec, custom: CustomDie[] = []): string {
  const find = dieLookup(custom);
  const terms = spec.terms.map((t) => (typeof t.die === 'number' ? `${t.count}d${t.die}` : `${t.count}×${find(t.die)?.name ?? '주사위'}`));
  const b = spec.bonus ? (spec.bonus > 0 ? `+${spec.bonus}` : `${spec.bonus}`) : '';
  return terms.join('+') + b;
}
/** 저장용 표기(커스텀은 [id]) */
export function diceNotation(spec: DiceSpec): string {
  const terms = spec.terms.map((t) => (typeof t.die === 'number' ? `${t.count}d${t.die}` : `${t.count}d[${t.die}]`));
  return terms.join('+') + (spec.bonus ? (spec.bonus > 0 ? `+${spec.bonus}` : `${spec.bonus}`) : '');
}

export const diceCount = (spec: DiceSpec) => spec.terms.reduce((s, t) => s + t.count, 0);

export function readLabel(r: ReadMode): string {
  if (r.type === 'count') return `${r.min} 이상 개수`;
  if (r.type === 'symbol') return `${SYMBOL_LABEL[r.symbol]} 면 수`;
  return READ_LABEL[r.type];
}

/** 주사위 하나의 면 목록 */
function facesOf(die: number | string, find: (id: string) => CustomDie | undefined): DieFace[] {
  if (typeof die === 'number') return Array.from({ length: die }, (_, i) => ({ value: i + 1 }));
  const d = find(die);
  return d && d.faces.length ? d.faces : [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }, { value: 5 }, { value: 6 }];
}

export interface RollResult {
  /** 나온 면(폭발로 더 굴린 면 포함) */
  faces: DieFace[];
  value: number;
  /** 화면용 설명: [3, 6→2] +1 = 12 */
  text: string;
}

/** 굴린 면으로 값을 읽습니다 */
function readFaces(per: DieFace[][], read: ReadMode, bonus: number): number {
  const first = per.map((f) => f[0]);
  switch (read.type) {
    case 'sum':
      return first.reduce((s, f) => s + f.value, 0) + bonus;
    case 'explode':
      return per.reduce((s, fs) => s + fs.reduce((a, f) => a + f.value, 0), 0) + bonus;
    case 'high':
      return Math.max(...first.map((f) => f.value)) + bonus;
    case 'low':
      return Math.min(...first.map((f) => f.value)) + bonus;
    case 'count':
      return first.filter((f) => f.value >= read.min).length + bonus;
    case 'same': {
      const m = new Map<number, number>();
      for (const f of first) m.set(f.value, (m.get(f.value) ?? 0) + 1);
      return Math.max(...m.values()) + bonus;
    }
    case 'symbol':
      return first.filter((f) => f.symbol === read.symbol).length + bonus;
  }
}

export function faceText(f: DieFace): string {
  return f.symbol ? `${f.emoji ?? ''}${SYMBOL_ICON[f.symbol]}` : String(f.value);
}

/** 굴리기. rand는 0~1 난수(게임 시드) */
export function roll(spec: DiceSpec, read: ReadMode, rand: () => number, custom: CustomDie[] = []): RollResult {
  const find = dieLookup(custom);
  const per: DieFace[][] = [];
  for (const t of spec.terms) {
    const faces = facesOf(t.die, find);
    const max = Math.max(...faces.map((f) => f.value));
    for (let i = 0; i < t.count; i++) {
      const got = [faces[Math.floor(rand() * faces.length) % faces.length]];
      if (read.type === 'explode') {
        while (got[got.length - 1].value === max && got.length <= EXPLODE_MAX) got.push(faces[Math.floor(rand() * faces.length) % faces.length]);
      }
      per.push(got);
    }
  }
  const value = readFaces(per, read, spec.bonus);
  const shown = per.map((fs) => fs.map(faceText).join('→')).join(', ');
  return { faces: per.flat(), value, text: `[${shown}]${spec.bonus ? (spec.bonus > 0 ? ` +${spec.bonus}` : ` ${spec.bonus}`) : ''} → ${value}` };
}

/** 확률 분포(값 → 확률). 경우의 수가 적으면 정확히, 많으면 고정 시드로 4만 번 굴려 추정 */
export function distribution(spec: DiceSpec, read: ReadMode, custom: CustomDie[] = []): Map<number, number> {
  const find = dieLookup(custom);
  const dice: DieFace[][] = [];
  for (const t of spec.terms) for (let i = 0; i < t.count; i++) dice.push(facesOf(t.die, find));
  const total = dice.reduce((s, f) => s * f.length, 1);
  const out = new Map<number, number>();
  const add = (v: number, p: number) => out.set(v, (out.get(v) ?? 0) + p);
  if (read.type !== 'explode' && total <= 200_000) {
    const idx = new Array(dice.length).fill(0);
    for (let n = 0; n < total; n++) {
      add(readFaces(dice.map((f, i) => [f[idx[i]]]), read, spec.bonus), 1 / total);
      for (let i = 0; i < idx.length; i++) {
        idx[i]++;
        if (idx[i] < dice[i].length) break;
        idx[i] = 0;
      }
    }
  } else {
    let st = 0x5eed1234;
    const rand = () => {
      st = (st + 0x6d2b79f5) | 0;
      let t = st;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const N = 40_000;
    for (let n = 0; n < N; n++) add(roll(spec, read, rand, custom).value, 1 / N);
  }
  return new Map([...out.entries()].sort((a, b) => a[0] - b[0]));
}

export function expectation(dist: Map<number, number>): number {
  let e = 0;
  for (const [v, p] of dist) e += v * p;
  return e;
}

/** 값 구간의 확률 */
export function chance(dist: Map<number, number>, min: number, max: number): number {
  let p = 0;
  for (const [v, q] of dist) if (v >= min && v <= max) p += q;
  return p;
}

export function valueRange(dist: Map<number, number>): [number, number] {
  const ks = [...dist.keys()];
  return [Math.min(...ks), Math.max(...ks)];
}

/** 사진 주사위: 내 카드 6장으로 면을 만듭니다. 면의 기호는 카드 종류·능력치로 정합니다 */
export function photoDie(id: string, name: string, cards: { id: string; category: string; element: Element; attack: number; health: number; emoji?: string }[]): CustomDie {
  const faces: DieFace[] = cards.slice(0, 6).map((c, i) => {
    let symbol: DieSymbol;
    if (c.category === 'spell') symbol = 'star';
    else if (c.category === 'equipment') symbol = c.attack >= c.health ? 'sword' : 'shield';
    else symbol = c.attack > c.health ? 'sword' : c.attack < c.health ? 'shield' : 'star';
    return { value: i + 1, symbol, element: c.element, cardId: c.id, emoji: c.emoji };
  });
  while (faces.length < 6) faces.push({ value: faces.length + 1, symbol: 'blank' });
  return { id, name, kind: 'photo', faces };
}

// ───────── 검사(파일에서 읽은 값)
const ELS: Element[] = ['fire', 'water', 'forest', 'light', 'shadow', 'steel', 'neutral'];
export function sanitizeDie(v: unknown): CustomDie | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || !/^[a-z0-9_-]{1,40}$/.test(o.id) || o.id.startsWith('el-')) return null;
  if (!Array.isArray(o.faces) || o.faces.length < 2 || o.faces.length > 20) return null;
  const faces: DieFace[] = [];
  for (const f of o.faces) {
    if (!f || typeof f !== 'object') return null;
    const fo = f as Record<string, unknown>;
    const value = Number(fo.value);
    if (!Number.isInteger(value) || value < 0 || value > 20) return null;
    const face: DieFace = { value };
    if (DIE_SYMBOLS.includes(fo.symbol as DieSymbol)) face.symbol = fo.symbol as DieSymbol;
    if (ELS.includes(fo.element as Element)) face.element = fo.element as Element;
    if (typeof fo.cardId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(fo.cardId)) face.cardId = fo.cardId;
    if (typeof fo.emoji === 'string' && [...fo.emoji].length <= 4) face.emoji = fo.emoji;
    faces.push(face);
  }
  const name = typeof o.name === 'string' ? [...o.name.replace(/[\u0000-\u001f<>]/g, '').trim()].slice(0, 20).join('') : '';
  return { id: o.id, name: name || '내 주사위', kind: o.kind === 'photo' ? 'photo' : 'custom', faces };
}

export function sanitizeRead(v: unknown): ReadMode {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  switch (o.type) {
    case 'high':
    case 'low':
    case 'same':
    case 'explode':
    case 'sum':
      return { type: o.type };
    case 'count':
      return { type: 'count', min: Math.max(0, Math.min(20, Math.round(Number(o.min) || 1))) };
    case 'symbol':
      return { type: 'symbol', symbol: DIE_SYMBOLS.includes(o.symbol as DieSymbol) ? (o.symbol as DieSymbol) : 'sword' };
    default:
      return { type: 'sum' };
  }
}

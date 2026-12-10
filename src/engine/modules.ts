// SPDX-License-Identifier: AGPL-3.0-or-later
// 룰 모듈(설계서 8.5): 코어(턴 진행·카드 사용·유닛 전투) 위에 데이터로 된 모듈을 더하고 뺍니다.
// 모듈 = 파라미터(주사위·읽는 방식·횟수) + 훅(끼어드는 시점) + 결과표(값 구간 → 효과) + 관계(충돌·필요) + 밸런스 정보(운 지수).
import { distribution, formatDice, parseDice, readLabel, sanitizeDie, sanitizeRead, type CustomDie, type DiceSpec, type ReadMode } from './dice';
import type { Effect, GameStyle, Rules } from './types';

export type ModuleId = 'combat-dice' | 'duel' | 'dice-ether' | 'dice-draw' | 'event-table' | 'initiative' | 'dice-victory' | 'luck-token' | 'no-counter';
export const MODULE_IDS: ModuleId[] = ['initiative', 'dice-ether', 'dice-draw', 'event-table', 'combat-dice', 'duel', 'no-counter', 'dice-victory', 'luck-token'];

export type HookId = 'gameStart' | 'turnStart' | 'gainEther' | 'draw' | 'damage' | 'victory' | 'anyRoll' | 'combat';
export const HOOK_LABEL: Record<HookId, string> = {
  gameStart: '게임 시작',
  turnStart: '턴 시작',
  gainEther: '자원 획득',
  draw: '드로우',
  damage: '피해 계산',
  victory: '승리 판정',
  anyRoll: '모든 굴림',
  combat: '유닛 전투',
};

export type ModuleCategory = 'resource' | 'combat' | 'deck' | 'victory' | 'event' | 'flow';
export const CATEGORY_NAME: Record<ModuleCategory, string> = { resource: '자원', combat: '전투', deck: '덱과 드로우', victory: '승리 조건', event: '사건', flow: '진행' };

/** 결과표 한 칸의 효과 */
export type ModEffect =
  | { kind: 'damage'; value: number } // 피해 수정
  | { kind: 'ether'; value: number } // 이번 턴 최대 에테르 증가량
  | { kind: 'draw'; value: number } // 추가 드로우
  | { kind: 'token'; value: number } // 승리 토큰
  | { kind: 'card'; effect: Effect }; // 카드와 같은 효과 DSL(굴린 사람 기준)

export interface TableRow {
  min: number;
  max: number;
  label?: string;
  effect: ModEffect | null;
}

export interface ModuleConfig {
  id: ModuleId;
  /** 주사위 표기(예: 2d6, 1d8+1d4, 1d6+2, 3d[el-fire]) */
  dice: string;
  read: ReadMode;
  table: TableRow[];
  /** 모듈별 횟수(행운 토큰 수, 승리에 필요한 토큰 수) */
  n?: number;
}

export interface ModuleDef {
  id: ModuleId;
  name: string;
  category: ModuleCategory;
  hook: HookId;
  summary: string;
  usesDice: boolean;
  /** 결과표 값의 뜻 */
  valueNote?: string;
  /** 결과표에 쓸 수 있는 효과 종류 */
  effects: ModEffect['kind'][];
  nLabel?: string;
  nRange?: [number, number];
  conflicts: ModuleId[];
  /** 주사위 모듈이 하나 이상 있어야 함 */
  needsDice?: boolean;
  /** 함께 쓸 수 없는 대전 방식 */
  badStyles?: GameStyle[];
  /** 운 지수 기본값(0~1): 결과가 운에 기대는 정도 */
  luck: number;
  defaults: Omit<ModuleConfig, 'id'>;
}

const dmg = (value: number): ModEffect => ({ kind: 'damage', value });
const row = (min: number, max: number, effect: ModEffect | null, label?: string): TableRow => ({ min, max, effect, ...(label ? { label } : {}) });
const card = (e: Partial<Effect> & Pick<Effect, 'action' | 'target' | 'amount'>): ModEffect => ({ kind: 'card', effect: { trigger: 'play', condition: { type: 'none' }, ...e } });

export const MODULES: Record<ModuleId, ModuleDef> = {
  initiative: {
    id: 'initiative',
    name: '선공 대결',
    category: 'flow',
    hook: 'gameStart',
    summary: '동전 대신 각자 주사위를 굴려 높은 쪽이 선공. 같으면 다시 굴립니다.',
    usesDice: true,
    effects: [],
    conflicts: [],
    luck: 0.05,
    defaults: { dice: '1d20', read: { type: 'sum' }, table: [] },
  },
  'dice-ether': {
    id: 'dice-ether',
    name: '주사위 에테르',
    category: 'resource',
    hook: 'gainEther',
    summary: '두 번째 턴부터 최대 에테르 +1 대신 주사위로 늘어나는 양을 정합니다(고정 에테르 대신).',
    usesDice: true,
    valueNote: '굴린 값',
    effects: ['ether'],
    conflicts: [],
    badStyles: ['tribute', 'land'],
    luck: 0.2,
    defaults: {
      dice: '1d4',
      read: { type: 'sum' },
      table: [row(1, 1, { kind: 'ether', value: 0 }), row(2, 3, { kind: 'ether', value: 1 }), row(4, 4, { kind: 'ether', value: 2 })],
    },
  },
  'dice-draw': {
    id: 'dice-draw',
    name: '주사위 드로우',
    category: 'deck',
    hook: 'draw',
    summary: '턴 시작 드로우 뒤에 주사위를 굴려 카드를 더 뽑습니다.',
    usesDice: true,
    valueNote: '굴린 값',
    effects: ['draw'],
    conflicts: [],
    luck: 0.1,
    defaults: { dice: '1d6', read: { type: 'sum' }, table: [row(1, 5, null), row(6, 6, { kind: 'draw', value: 1 })] },
  },
  'event-table': {
    id: 'event-table',
    name: '턴 사건표',
    category: 'event',
    hook: 'turnStart',
    summary: '턴마다 주사위로 사건표의 사건이 일어납니다. 효과는 그 턴 주인 기준이에요.',
    usesDice: true,
    valueNote: '굴린 값',
    effects: ['card', 'ether', 'draw'],
    conflicts: [],
    luck: 0.25,
    defaults: {
      dice: '2d6',
      read: { type: 'sum' },
      table: [
        row(2, 3, card({ action: 'damage', target: 'myLeader', amount: 2 }), '낙뢰'),
        row(4, 6, null, '잠잠함'),
        row(7, 7, { kind: 'draw', value: 1 }, '떠돌이 상인'),
        row(8, 10, null, '잠잠함'),
        row(11, 11, { kind: 'ether', value: 1 }, '에테르 샘'),
        row(12, 12, card({ action: 'damage', target: 'allEnemyUnits', amount: 1 }), '유성우'),
      ],
    },
  },
  'combat-dice': {
    id: 'combat-dice',
    name: '전투 주사위',
    category: 'combat',
    hook: 'damage',
    summary: '유닛이 공격할 때 공격자가 주사위를 굴려 피해를 더하거나 뺍니다.',
    usesDice: true,
    valueNote: '굴린 값',
    effects: ['damage'],
    conflicts: ['duel'],
    luck: 0.18,
    defaults: { dice: '1d6', read: { type: 'sum' }, table: [row(1, 1, dmg(-1), '빗나감'), row(2, 5, null), row(6, 6, dmg(2), '치명타')] },
  },
  duel: {
    id: 'duel',
    name: '공방 대결',
    category: 'combat',
    hook: 'damage',
    summary: '공격자 주사위 + 공격력 vs 방어자 주사위 + 체력÷2(리더는 방어도÷2). 차이에 따라 피해가 바뀝니다.',
    usesDice: true,
    valueNote: '공격 합계 − 방어 합계',
    effects: ['damage'],
    conflicts: ['combat-dice'],
    luck: 0.22,
    defaults: { dice: '1d6', read: { type: 'sum' }, table: [row(-99, -1, dmg(-1), '막힘'), row(0, 0, null, '팽팽'), row(1, 99, dmg(1), '관통')] },
  },
  'no-counter': {
    id: 'no-counter',
    name: '반격 없음',
    category: 'combat',
    hook: 'combat',
    summary: '공격받은 유닛이 반격하지 않습니다. 먼저 치는 쪽이 유리해요.',
    usesDice: false,
    effects: [],
    conflicts: [],
    luck: 0,
    defaults: { dice: '1d6', read: { type: 'sum' }, table: [] },
  },
  'dice-victory': {
    id: 'dice-victory',
    name: '주사위 승리',
    category: 'victory',
    hook: 'victory',
    summary: '턴마다 주사위를 굴려 결과표대로 승리 토큰을 얻고, 정한 개수를 모으면 이깁니다. 리더 체력 0 승리도 그대로예요.',
    usesDice: true,
    valueNote: '같은 눈 묶음 크기',
    effects: ['token'],
    nLabel: '승리에 필요한 토큰',
    nRange: [1, 10],
    conflicts: [],
    luck: 0.3,
    defaults: { dice: '3d6', read: { type: 'same' }, table: [row(1, 2, null), row(3, 3, { kind: 'token', value: 1 }, '트리플')], n: 3 },
  },
  'luck-token': {
    id: 'luck-token',
    name: '행운 토큰',
    category: 'flow',
    hook: 'anyRoll',
    summary: '한 판에 정한 횟수만큼, 나쁜 결과가 나온 굴림을 자동으로 다시 굴립니다. 최솟값이 2번 연속 나오면 다음 굴림 +1.',
    usesDice: false,
    effects: [],
    nLabel: '다시 굴리기 횟수',
    nRange: [1, 5],
    conflicts: [],
    needsDice: true,
    luck: -0.05,
    defaults: { dice: '1d6', read: { type: 'sum' }, table: [], n: 2 },
  },
};

export function defaultModule(id: ModuleId): ModuleConfig {
  const d = MODULES[id].defaults;
  return structuredClone({ id, ...d });
}

export const moduleOf = (r: Rules, id: ModuleId): ModuleConfig | undefined => r.modules?.find((m) => m.id === id);

export function specOf(m: ModuleConfig): DiceSpec {
  return parseDice(m.dice) ?? { terms: [{ die: 6, count: 1 }], bonus: 0 };
}

export function rowFor(m: ModuleConfig, value: number): TableRow | undefined {
  return m.table.find((r) => value >= r.min && value <= r.max);
}

/** 굴린 사람에게 나쁜 결과인지(행운 토큰이 다시 굴림) */
export function isBadEffect(e: ModEffect | null | undefined, id: ModuleId): boolean {
  if (!e) return id === 'dice-ether';
  switch (e.kind) {
    case 'damage':
      return e.value < 0;
    case 'ether':
      return e.value < 1;
    case 'draw':
    case 'token':
      return e.value < 0;
    case 'card': {
      const mine = e.effect.target === 'myLeader' || e.effect.target === 'allAllyUnits' || e.effect.target === 'randomAllyUnit';
      const harmful = e.effect.action === 'damage' || e.effect.action === 'debuff' || e.effect.action === 'destroy' || e.effect.action === 'freeze';
      return mine === harmful;
    }
  }
}

export function effectLabel(e: ModEffect | null): string {
  if (!e) return '효과 없음';
  switch (e.kind) {
    case 'damage':
      return `피해 ${e.value >= 0 ? '+' : ''}${e.value}`;
    case 'ether':
      return `최대 에테르 +${e.value}`;
    case 'draw':
      return `카드 ${e.value}장 더 뽑기`;
    case 'token':
      return `승리 토큰 +${e.value}`;
    case 'card':
      return '카드 효과';
  }
}

export interface ModuleCheck {
  errors: string[];
  warnings: string[];
  /** 충돌할 때 제안하는 대안 */
  suggestions: { text: string; remove?: ModuleId }[];
}

/** 모듈 조합 검사: 충돌, 필요 관계, 대전 방식, 결과표 빈칸 */
export function checkModules(r: Rules): ModuleCheck {
  const out: ModuleCheck = { errors: [], warnings: [], suggestions: [] };
  const mods = r.modules ?? [];
  const ids = new Set(mods.map((m) => m.id));
  const style = r.style ?? 'growth';
  for (const m of mods) {
    const def = MODULES[m.id];
    for (const c of def.conflicts) {
      if (ids.has(c) && m.id < c) {
        out.errors.push(`'${def.name}'와 '${MODULES[c].name}'는 함께 쓸 수 없어요(둘 다 ${HOOK_LABEL[def.hook]}에 끼어듦).`);
        out.suggestions.push({ text: `'${MODULES[c].name}' 빼기`, remove: c }, { text: `'${def.name}' 빼기`, remove: m.id });
      }
    }
    if (def.badStyles?.includes(style)) {
      out.errors.push(`'${def.name}'는 이 대전 방식에서는 쓸 수 없어요.`);
      out.suggestions.push({ text: `'${def.name}' 빼기`, remove: m.id });
    }
    if (def.needsDice && !mods.some((x) => MODULES[x.id].usesDice)) out.warnings.push(`'${def.name}'는 주사위 모듈이 있어야 쓰여요(카드의 주사위 효과에는 적용되지 않아요).`);
    if (def.usesDice) {
      const spec = parseDice(m.dice);
      if (!spec) {
        out.errors.push(`'${def.name}': 주사위 표기를 읽을 수 없어요(예: 2d6, 1d8+1d4, 1d6+2).`);
        continue;
      }
      if (def.effects.length && m.table.length) {
        const dist = distribution(spec, m.read, r.customDice);
        const hole = [...dist.keys()].filter((v) => !rowFor(m, v));
        if (m.id !== 'duel' && hole.length) out.warnings.push(`'${def.name}': 결과표에 없는 값 ${hole.slice(0, 6).join(', ')}${hole.length > 6 ? '…' : ''}은(는) 효과 없음으로 처리돼요.`);
      }
      for (const t of spec.terms) if (typeof t.die === 'string' && !(r.customDice ?? []).some((d) => d.id === t.die) && !t.die.startsWith('el-')) out.errors.push(`'${def.name}': 없는 주사위를 쓰고 있어요.`);
    }
  }
  return out;
}

/** 운 지수 추정(0~1). 시뮬레이션에서는 실제로 굴림이 바꾼 양으로 다시 잽니다 */
export function luckIndex(r: Rules): number {
  const sum = (r.modules ?? []).reduce((s, m) => s + MODULES[m.id].luck, 0);
  return Math.max(0, Math.min(1, sum));
}

/** 공식 구성(모듈 없음)만 랭크전에 쓸 수 있습니다 */
export const isRankedOk = (r: Rules) => !(r.modules ?? []).length && !(r.customDice ?? []).length;

export function moduleSummary(m: ModuleConfig, custom: CustomDie[] = []): string {
  const def = MODULES[m.id];
  if (!def.usesDice) return def.nLabel ? `${def.name} ${m.n ?? def.defaults.n}` : def.name;
  const spec = parseDice(m.dice);
  return `${def.name}(${spec ? formatDice(spec, custom) : m.dice}${m.read.type !== 'sum' ? ` ${readLabel(m.read)}` : ''})`;
}

// ───────── 검사(파일에서 읽은 값)
const EFFECT_KINDS = ['damage', 'ether', 'draw', 'token', 'card'] as const;
const int = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};

/** 결과표 효과 검사. 카드 효과는 validateEffect(플레이어 파일 검사기)를 넘겨받아 씁니다 */
export function sanitizeModules(v: unknown, validateEffect: (e: unknown) => Effect | null, customDice: CustomDie[] = []): ModuleConfig[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: ModuleConfig[] = [];
  for (const x of v.slice(0, MODULE_IDS.length)) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (!MODULE_IDS.includes(o.id as ModuleId) || out.some((m) => m.id === o.id)) continue;
    const id = o.id as ModuleId;
    const def = MODULES[id];
    const dice = typeof o.dice === 'string' && parseDice(o.dice) ? o.dice.replace(/\s+/g, '').toLowerCase() : def.defaults.dice;
    const spec = parseDice(dice)!;
    if (spec.terms.some((t) => typeof t.die === 'string' && !t.die.startsWith('el-') && !customDice.some((d) => d.id === t.die))) continue;
    const table: TableRow[] = [];
    for (const r of Array.isArray(o.table) ? o.table.slice(0, 24) : []) {
      if (!r || typeof r !== 'object') continue;
      const ro = r as Record<string, unknown>;
      const min = int(ro.min, -99, 999);
      const max = Math.max(min, int(ro.max, -99, 999));
      let effect: ModEffect | null = null;
      const e = ro.effect as Record<string, unknown> | null;
      if (e && typeof e === 'object' && EFFECT_KINDS.includes(e.kind as (typeof EFFECT_KINDS)[number]) && def.effects.includes(e.kind as ModEffect['kind'])) {
        if (e.kind === 'card') {
          const ce = validateEffect(e.effect);
          if (ce) effect = { kind: 'card', effect: ce };
        } else effect = { kind: e.kind as 'damage', value: int(e.value, e.kind === 'damage' ? -5 : 0, 5) };
      }
      const label = typeof ro.label === 'string' ? [...ro.label.replace(/[\u0000-\u001f<>]/g, '').trim()].slice(0, 12).join('') : '';
      table.push({ min, max, effect, ...(label ? { label } : {}) });
    }
    const m: ModuleConfig = { id, dice, read: sanitizeRead(o.read), table };
    if (def.nRange) m.n = int(o.n, def.nRange[0], def.nRange[1], def.defaults.n ?? def.nRange[0]);
    out.push(m);
  }
  return out;
}

export function sanitizeCustomDice(v: unknown): CustomDie[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: CustomDie[] = [];
  for (const d of v.slice(0, 12)) {
    const s = sanitizeDie(d);
    if (s && !out.some((x) => x.id === s.id)) out.push(s);
  }
  return out;
}

import type { RulePreset, Rules } from '../engine/types';

export const STANDARD_RULES: Rules = {
  leaderHp: 30,
  deckSize: 30,
  copies: 2,
  startHandFirst: 3,
  startHandSecond: 4,
  startEther: 1,
  maxEther: 10,
  etherPerTurn: 1,
  drawPerTurn: 1,
  handLimit: 10,
  frontSlots: 3,
  backSlots: 3,
  turnSeconds: 75,
  skillCost: 2,
  moveCost: 1,
  tagSynergy: 1,
  enforceElements: true,
};

export const BUILTIN_PRESETS: RulePreset[] = [
  { id: 'standard', name: '스탠다드', description: '기본 규칙. 학습과 랭크전 기준.', rules: STANDARD_RULES, builtin: true },
  {
    id: 'speed',
    name: '스피드 배틀',
    description: '체력 20, 덱 20, 시작 에테르 3, 턴 45초. 5분 안팎 한 판.',
    rules: { ...STANDARD_RULES, leaderHp: 20, deckSize: 20, startEther: 3, turnSeconds: 45 },
    builtin: true,
  },
  {
    id: 'album',
    name: '앨범 대전',
    description: '한 앨범의 이미지 15장 × 2장, 동료 효과 2배. 내 사진 테마 덱끼리 대결.',
    rules: { ...STANDARD_RULES, tagSynergy: 2, enforceElements: false },
    builtin: true,
  },
];

/** 8.1 룰 편집기 숫자 항목과 범위 */
export const RULE_FIELDS: { key: keyof Rules; label: string; min: number; max: number }[] = [
  { key: 'leaderHp', label: '리더 체력', min: 10, max: 80 },
  { key: 'deckSize', label: '덱 크기', min: 15, max: 60 },
  { key: 'copies', label: '같은 카드 장수', min: 1, max: 4 },
  { key: 'startHandFirst', label: '시작 손패(선공)', min: 1, max: 7 },
  { key: 'startHandSecond', label: '시작 손패(후공)', min: 1, max: 7 },
  { key: 'startEther', label: '시작 에테르', min: 0, max: 5 },
  { key: 'maxEther', label: '최대 에테르', min: 5, max: 15 },
  { key: 'etherPerTurn', label: '턴당 에테르 증가', min: 1, max: 2 },
  { key: 'drawPerTurn', label: '턴당 드로우', min: 1, max: 3 },
  { key: 'frontSlots', label: '전열 칸', min: 2, max: 5 },
  { key: 'backSlots', label: '후열 칸 (0 = 단일 열)', min: 0, max: 5 },
  { key: 'turnSeconds', label: '턴 제한 시간(초, 0=무제한)', min: 0, max: 300 },
  { key: 'tagSynergy', label: '동료 효과 배율', min: 0, max: 3 },
];

export function clampRules(r: Rules): Rules {
  const out = { ...r };
  for (const f of RULE_FIELDS) {
    const v = Number(out[f.key]);
    (out[f.key] as number) = Math.min(f.max, Math.max(f.min, Number.isFinite(v) ? Math.round(v) : (STANDARD_RULES[f.key] as number)));
  }
  return out;
}

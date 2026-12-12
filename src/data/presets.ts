import type { RulePreset, Rules } from '../engine/types';
import { defaultModule, type ModuleConfig, type ModuleId } from '../engine/modules';

const mod = (id: ModuleId, over: Partial<ModuleConfig> = {}): ModuleConfig => ({ ...defaultModule(id), ...over });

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
  frontSlots: 6,
  backSlots: 0,
  turnSeconds: 75,
  skillCost: 2,
  tagSynergy: 1,
  enforceElements: true,
};

/** 설계 2.0 코어 규칙: 덱 20, 체력 20, 에테르 최대 8, 한 줄 5칸, 손패 8, 턴 60초, 리더 스킬 없음, 멀리건 1회, 에이스 */
export const CORE_RULES: Rules = {
  ...STANDARD_RULES,
  leaderHp: 20,
  deckSize: 20,
  copies: 2,
  startHandFirst: 3,
  startHandSecond: 5,
  startEther: 1,
  maxEther: 8,
  handLimit: 8,
  frontSlots: 5,
  backSlots: 0,
  turnSeconds: 60,
  enforceElements: false,
  core: true,
};

export const CORE_PRESET_ID = 'core';

const P = (id: string, name: string, description: string, over: Partial<Rules>): RulePreset => ({
  id,
  name,
  description,
  rules: { ...STANDARD_RULES, ...over },
  builtin: true,
});

export const BUILTIN_PRESETS: RulePreset[] = [
  { id: CORE_PRESET_ID, name: '아트포지 기본', description: '덱 20장, 체력 20, 에테르 최대 8, 한 줄 보드 5칸. 리더 스킬 없음, 시작 손패 한 번 바꾸기, 에이스 각성.', rules: CORE_RULES, builtin: true },
  // 대전 틀이 크게 다른 것만: 대전 방식 4종 + 주사위 모듈 2종(그 밖의 변형은 규칙 편집기로)
  P('standard', '스탠다드', '기본 규칙. 학습과 랭크전 기준.', {}),
  P('evolveDuel', '진화 결투', '진화형. 체력 20, 선공은 5번째 턴부터 진화 2번, 후공은 4번째 턴부터 3번. 진화하면 +2/+2, 막 나온 유닛도 유닛을 공격할 수 있어요.', {
    style: 'evolve', leaderHp: 20, startHandFirst: 4, startHandSecond: 4,
  }),
  P('tributeDuel', '제물 소환 결투', '제물 소환형. 에테르 없이 한 턴에 한 번 소환, 코스트 5~6은 제물 1, 7 이상은 제물 2. 마법은 덮어 두면 함정. 시작 손패 선공 5장·후공 6장. 생명력 8000(수치 500배 표시).', {
    style: 'tribute', statScale: 500, leaderHp: 16, startHandFirst: 5, startHandSecond: 6, handLimit: 8, turnSeconds: 90,
  }),
  P('landDuel', '대지 결투', '대지 자원형. 덱에 대지가 섞여 들어가고 한 턴에 한 장 놓아 에테르를 늘려요. 공격은 리더만 노리고 막는 쪽이 자기 유닛으로 막을지 정해요. 마법은 상대 공격 중에도 즉시 사용.', {
    style: 'land', leaderHp: 20, startEther: 0, etherPerTurn: 0, maxEther: 15, startHandFirst: 7, startHandSecond: 7, handLimit: 10, turnSeconds: 90,
  }),
  P('boardgameNight', '보드게임 나이트', '주사위 에테르(1d4) + 턴 사건표(2d6) + 주사위 승리(3d6 트리플 3번). 매 턴 무슨 일이 생길지 몰라요.', {
    modules: [mod('dice-ether'), mod('event-table'), mod('dice-victory')],
  }),
  P('multDuel', '배율 결투', '동시 굴림 배율(완만) + 역전 보정 + 행운 토큰. 유닛끼리 맞붙으면 양쪽이 동시에 굴려 공격력에 배율을 곱해요. 약한 카드도 6이 나오면 역전할 수 있어요.', {
    modules: [mod('mult-dice'), mod('luck-token')],
  }),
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
  { key: 'etherPerTurn', label: '턴당 에테르 증가', min: 0, max: 2 },
  { key: 'drawPerTurn', label: '턴당 드로우', min: 1, max: 3 },
  { key: 'frontSlots', label: '전장 칸', min: 3, max: 8 },
  { key: 'turnSeconds', label: '턴 제한 시간(초, 0=무제한)', min: 0, max: 300 },
  { key: 'tagSynergy', label: '동료 효과 배율', min: 0, max: 3 },
  { key: 'handLimit', label: '손패 한도', min: 5, max: 15 },
  { key: 'skillCost', label: '리더 스킬 비용', min: 0, max: 4 },
  { key: 'maxUnits', label: '덱 유닛 최대 장수(0=무제한)', min: 0, max: 60 },
  { key: 'chaosEvery', label: 'N라운드마다 변이 추가(0=끔)', min: 0, max: 10 },
];

export function clampRules(r: Rules): Rules {
  const out = { ...r };
  // 예전 규칙의 전열+후열은 한 줄 전장으로 합칩니다
  const slots = (Number(out.frontSlots) || 0) + (Number(out.backSlots) || 0);
  out.frontSlots = slots > 0 ? slots : STANDARD_RULES.frontSlots;
  out.backSlots = 0;
  delete (out as { moveCost?: number }).moveCost;
  if (out.style && !['growth', 'evolve', 'tribute', 'land'].includes(out.style)) delete out.style;
  if (out.statScale !== undefined) out.statScale = Math.max(1, Math.min(1000, Math.round(Number(out.statScale) || 1)));
  for (const f of RULE_FIELDS) {
    const v = Number(out[f.key]);
    const fallback = (STANDARD_RULES[f.key] as number | undefined) ?? 0;
    (out[f.key] as number) = Math.min(f.max, Math.max(f.min, Number.isFinite(v) ? Math.round(v) : fallback));
  }
  const mod: Rules['costMod'] = {};
  for (const [k, v] of Object.entries(out.costMod ?? {})) {
    const n = Math.max(-2, Math.min(2, Math.round(Number(v) || 0)));
    if (n) mod[k as keyof typeof mod] = n;
  }
  out.costMod = mod;
  return out;
}

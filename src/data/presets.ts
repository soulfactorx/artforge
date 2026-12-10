import type { RulePreset, Rules } from '../engine/types';
import { defaultModule, MULT_TABLES, type ModuleConfig, type ModuleId } from '../engine/modules';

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
  frontSlots: 3,
  backSlots: 3,
  turnSeconds: 75,
  skillCost: 2,
  moveCost: 1,
  tagSynergy: 1,
  enforceElements: true,
};

const P = (id: string, name: string, description: string, over: Partial<Rules>): RulePreset => ({
  id,
  name,
  description,
  rules: { ...STANDARD_RULES, ...over },
  builtin: true,
});

export const BUILTIN_PRESETS: RulePreset[] = [
  P('standard', '스탠다드', '기본 규칙. 학습과 랭크전 기준.', {}),
  P('beginner', '입문 연습', '체력 40, 시작 에테르 2, 시간 제한 없음. 규칙을 천천히 익히기 좋아요.', { leaderHp: 40, startEther: 2, turnSeconds: 0 }),
  P('speed', '스피드 배틀', '체력 20, 덱 20, 시작 에테르 3, 턴 45초. 5분 안팎 한 판.', { leaderHp: 20, deckSize: 20, startEther: 3, turnSeconds: 45 }),
  P('suddenDeath', '서든 데스', '체력 15, 덱 20, 시작 에테르 2. 한 번의 실수가 승부를 가릅니다.', { leaderHp: 15, deckSize: 20, startEther: 2, turnSeconds: 45 }),
  P('album', '앨범 대전', '속성 제한 없음, 동료 효과 2배. 내 사진 테마 덱끼리 대결.', { tagSynergy: 2, enforceElements: false }),
  P('highlander', '하이랜더', '덱 40장, 모든 카드 1장씩, 속성 제한 없음, 리더 스킬 1 에테르. 매판 다른 전개.', {
    deckSize: 40, copies: 1, enforceElements: false, skillCost: 1,
  }),
  P('monsterPark', '몬스터 파크', '캐릭터 금지, 전열 4칸, 마법 코스트 +1. 소환수끼리 몸으로 부딪히는 보드전.', {
    bannedCategories: ['character'], frontSlots: 4, costMod: { spell: 1 },
  }),
  P('magicSchool', '마법 학교', '유닛 최대 10장, 마법 코스트 −1(최소 1), 손패 12장. 콤보와 연쇄 위주.', {
    maxUnits: 10, costMod: { spell: -1 }, handLimit: 12,
  }),
  P('giants', '거인의 땅', '체력 40, 시작 에테르 5, 최대 12. 고코스트 카드가 빨리 나오는 화려한 판.', { leaderHp: 40, startEther: 5, maxEther: 12 }),
  P('chaos', '혼돈의 아레나', '3라운드마다 변이 규칙이 하나씩 무작위로 추가됩니다. 예상 못한 역전.', { chaosEvery: 3 }),
  P('smallGiants', '작은 거인들', '모든 유닛 체력 최대 5. 큰 몸집보다 효과와 숫자 싸움.', { mutators: ['smallGiants'] }),
  P('upsideDown', '뒤바뀜 세상', '유닛의 공격력과 체력이 서로 바뀝니다. 탱커가 딜러가 되는 판.', { mutators: ['swap'] }),
  P('drawFest', '드로우 축제', '턴마다 2장 드로우, 손패 12장, 상대 손패 공개.', { mutators: ['doubleDraw', 'revealHand'], handLimit: 12 }),
  P('lastLight', '마지막 빛', '체력 25, 리더 체력 10 이하면 모든 카드 코스트 −1. 막판 역전이 쉬워요.', { leaderHp: 25, mutators: ['lastLight'] }),
  P('glass', '유리 대포', '유닛 공격력 +1·체력 −1, 시작 에테르 2. 빠르고 공격적인 판.', { mutators: ['glassCannon'], startEther: 2 }),
  P('bounty', '풍요의 샘', '매 턴 에테르 +1. 한 턴에 여러 장을 쏟아붓는 판.', { mutators: ['abundance'] }),
  // ── 대전 방식이 다른 프리셋(같은 카드·덱을 그대로 씁니다)
  P('evolveDuel', '진화 결투', '진화형. 체력 20, 선공은 5번째 턴부터 진화 2번, 후공은 4번째 턴부터 3번. 진화하면 +2/+2, 막 나온 유닛도 유닛을 공격할 수 있어요.', {
    style: 'evolve', leaderHp: 20, startHandFirst: 4, startHandSecond: 4,
  }),
  P('tributeDuel', '제물 소환 결투', '제물 소환형. 에테르 없이 한 턴에 한 번 소환, 코스트 5~6은 제물 1, 7 이상은 제물 2. 마법은 덮어 두면 함정. 생명력 8000(수치 500배 표시).', {
    style: 'tribute', statScale: 500, leaderHp: 16, startHandFirst: 5, startHandSecond: 5, handLimit: 8, turnSeconds: 90,
  }),
  // ── 룰 모듈(주사위) 프리셋: 캐주얼·친구 대전용, 랭크전 제외
  P('diceArena', '주사위 아레나', '스탠다드 + 전투 주사위(1d6: 1이면 −1, 6이면 +2) + 행운 토큰 2개 + 선공 대결(1d20).', {
    modules: [mod('initiative'), mod('combat-dice'), mod('luck-token')],
  }),
  P('boardgameNight', '보드게임 나이트', '주사위 에테르(1d4) + 턴 사건표(2d6) + 주사위 승리(3d6 트리플 3번). 매 턴 무슨 일이 생길지 몰라요.', {
    modules: [mod('dice-ether'), mod('event-table'), mod('dice-victory')],
  }),
  P('fateDuel', '운명의 결투', '공방 대결(2d20 중 높은 값) + 반격 없음. 먼저 치고 주사위로 승부를 봅니다.', {
    modules: [mod('duel', { dice: '2d20', read: { type: 'high' }, table: [{ min: -99, max: -6, effect: { kind: 'damage', value: -2 }, label: '완벽한 방어' }, { min: -5, max: -1, effect: { kind: 'damage', value: -1 }, label: '막힘' }, { min: 0, max: 5, effect: null, label: '접전' }, { min: 6, max: 99, effect: { kind: 'damage', value: 2 }, label: '일격' }] }), mod('no-counter')],
  }),
  P('multDuel', '배율 결투', '동시 굴림 배율(완만) + 역전 보정 + 행운 토큰. 유닛끼리 맞붙으면 양쪽이 동시에 굴려 공격력에 배율을 곱해요. 약한 카드도 6이 나오면 역전할 수 있어요.', {
    modules: [mod('mult-dice'), mod('luck-token')],
  }),
  P('upsetArena', '역전의 무대', '동시 굴림 배율(극적) + 역전 보정 강함. 코스트가 2 이상 낮은 유닛이 6, 상대가 1~3이면 역전 일격으로 바로 쓰러뜨려요.', {
    modules: [mod('mult-dice', { mode: 'dramatic', table: structuredClone(MULT_TABLES.dramatic), comeback: 'strong' })],
  }),
  P('elementDice', '속성 주사위 파티', '속성 제한 없음. 전투 주사위로 화염 주사위 2개를 굴려 칼 면 수만큼 피해 +, 빈 면 둘이면 −1. 주사위 드로우.', {
    enforceElements: false,
    modules: [
      mod('combat-dice', { dice: '2d[el-fire]', read: { type: 'symbol', symbol: 'sword' }, table: [{ min: 0, max: 0, effect: { kind: 'damage', value: -1 }, label: '헛손질' }, { min: 1, max: 1, effect: null }, { min: 2, max: 2, effect: { kind: 'damage', value: 2 }, label: '쌍검' }] }),
      mod('dice-draw'),
    ],
  }),
  P('landDuel', '대지 결투', '대지 자원형. 덱에 대지가 섞여 들어가고 한 턴에 한 장 놓아 에테르를 늘려요. 공격은 리더만 노리고 막는 쪽이 자기 유닛으로 막을지 정해요. 마법은 상대 공격 중에도 즉시 사용.', {
    style: 'land', leaderHp: 20, startEther: 0, etherPerTurn: 0, maxEther: 15, startHandFirst: 7, startHandSecond: 7, handLimit: 10, turnSeconds: 90,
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
  { key: 'frontSlots', label: '전열 칸', min: 2, max: 5 },
  { key: 'backSlots', label: '후열 칸 (0 = 단일 열)', min: 0, max: 5 },
  { key: 'turnSeconds', label: '턴 제한 시간(초, 0=무제한)', min: 0, max: 300 },
  { key: 'tagSynergy', label: '동료 효과 배율', min: 0, max: 3 },
  { key: 'handLimit', label: '손패 한도', min: 5, max: 15 },
  { key: 'skillCost', label: '리더 스킬 비용', min: 0, max: 4 },
  { key: 'maxUnits', label: '덱 유닛 최대 장수(0=무제한)', min: 0, max: 60 },
  { key: 'chaosEvery', label: 'N라운드마다 변이 추가(0=끔)', min: 0, max: 10 },
];

export function clampRules(r: Rules): Rules {
  const out = { ...r };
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

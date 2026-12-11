import type { Action, Category, Effect, Element, Keyword, Rarity, TargetKind, Trigger, GameStyle } from './types';

export const ELEMENT_LABEL: Record<Element, string> = {
  fire: '화염',
  water: '해류',
  forest: '숲',
  light: '광휘',
  shadow: '그림자',
  steel: '강철',
  neutral: '무색',
};

export const ELEMENT_COLOR: Record<Element, string> = {
  fire: '#e8573c',
  water: '#3b8fe0',
  forest: '#3fae5a',
  light: '#e9c446',
  shadow: '#8a5cc7',
  steel: '#8f9aa6',
  neutral: '#c9c3b8',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  character: '캐릭터',
  beast: '소환수',
  equipment: '아이템(장비)',
  spell: '마법',
};

export const RARITY_LABEL: Record<Rarity, string> = {
  common: '일반',
  rare: '레어',
  epic: '에픽',
  legendary: '레전드',
};

export const KEYWORD_LABEL: Record<Keyword, string> = {
  guard: '수호',
  charge: '돌격',
  rush: '기습',
  ranged: '원거리',
  barrier: '방벽',
  lifesteal: '흡수',
  stealth: '위장',
  growth: '성장',
};

/** 키워드 아이콘(카드·용어 칩에 같이 표시) */
export const KEYWORD_ICON: Record<Keyword, string> = {
  guard: '🛡',
  charge: '⚡',
  rush: '💨',
  ranged: '🏹',
  barrier: '🫧',
  lifesteal: '🩸',
  stealth: '👁‍🗨',
  growth: '🌱',
};

export const KEYWORD_RULE: Record<Keyword, string> = {
  guard: '상대는 이 유닛부터 공격해야 합니다.',
  charge: '소환된 턴에 리더 포함 공격할 수 있습니다.',
  rush: '소환된 턴에 유닛만 공격할 수 있습니다.',
  ranged: '공격할 때 반격을 받지 않습니다.',
  barrier: '처음 받는 피해 1회를 무효로 합니다.',
  lifesteal: '준 피해만큼 내 리더를 회복합니다.',
  stealth: '공격하기 전까지 상대가 공격하거나 대상으로 지정할 수 없습니다.',
  growth: '내 턴 종료 시 +1/+1 (최대 2회).',
};

const TRIGGER_LABEL: Record<Trigger, string> = {
  play: '등장',
  death: '잔향',
  turnStart: '내 턴 시작',
  turnEnd: '내 턴 종료',
};

export const TARGET_LABEL: Record<TargetKind, string> = {
  self: '이 유닛',
  chosenEnemy: '선택한 적',
  chosenEnemyUnit: '적 유닛 하나',
  chosenAllyUnit: '아군 유닛 하나',
  randomEnemy: '무작위 적',
  randomEnemyUnit: '무작위 적 유닛',
  randomAllyUnit: '무작위 아군 유닛',
  enemyLeader: '적 리더',
  myLeader: '내 리더',
  allEnemyUnits: '모든 적 유닛',
  allAllyUnits: '아군 전체',
  allyTagUnits: '같은 태그 아군 전체',
  none: '',
};

function sign(n: number) {
  return n >= 0 ? `+${n}` : `${n}`;
}

function actionText(e: Effect, k = 1): string {
  const t = e.target === 'allyTagUnits' && e.tag ? `아군 [${e.tag}] 유닛 모두` : TARGET_LABEL[e.target];
  const a: Record<Action, () => string> = {
    damage: () => `${t}에게 피해 ${e.amount * k}`,
    heal: () => `${t} 체력 ${e.amount * k} 회복`,
    draw: () => `카드 ${e.amount}장 드로우`,
    buff: () => `${t} ${sign(e.amount * k)}/${sign((e.amount2 ?? 0) * k)}`,
    debuff: () => `${t} 공격력 -${e.amount * k}`,
    summon: () => `${(e.amount2 ?? 1) * k}/${(e.amount3 ?? 1) * k} 토큰 ${e.amount}개 소환`,
    freeze: () => `${t} 빙결`,
    grantBarrier: () => `${t}에게 방벽 부여`,
    bounce: () => `${t}을(를) 손으로 되돌리기`,
    destroy: () => `${t} 파괴`,
    gainEther: () => `이번 턴 에테르 +${e.amount}`,
    armor: () => `내 리더 방어도 +${e.amount * k}`,
    rollDamage: () => `🎲 ${t}에게 피해 ${e.amount}d${e.amount2 ?? 6}${k !== 1 ? `×${k}` : ''}`,
  };
  return a[e.action]();
}

/** 효과 DSL을 화면 문장으로 바꿉니다. 마법·리더 스킬은 트리거 표기를 생략합니다. */
export function effectText(e: Effect, opts: { bare?: boolean; scale?: number } = {}): string {
  const cond = e.condition.type === 'allyTag' ? `함께[${e.condition.tag}] ` : '';
  const body = actionText(e, opts.scale ?? 1);
  return opts.bare ? cond + body : `${cond}${TRIGGER_LABEL[e.trigger]}: ${body}`;
}

export function cardEffectLines(effects: Effect[], isSpell: boolean, scale = 1): string[] {
  return effects.map((e) => effectText(e, { bare: isSpell, scale }));
}

export const STYLE_LABEL: Record<GameStyle, string> = {
  growth: '마나 성장형',
  evolve: '진화형',
  tribute: '제물 소환형',
  land: '대지 자원형',
};
export const STYLE_DESC: Record<GameStyle, string> = {
  growth: '매 턴 에테르가 1씩 늘어나고, 낸 유닛은 다음 턴부터 공격합니다(기본).',
  evolve: '정해진 턴부터 진화 포인트로 한 턴에 한 번 유닛을 +2/+2 진화. 막 나온 유닛도 진화하면 유닛을 공격할 수 있어요.',
  tribute: '에테르 없음. 유닛은 한 턴에 한 번 소환, 코스트 5~6은 제물 1, 7 이상은 제물 2. 마법은 덮어 두면 상대 공격 때 함정으로 발동. 소환한 턴에도 공격 가능.',
  land: '덱에 대지 카드가 섞이고 한 턴에 한 장 놓아 최대 에테르를 늘려요. 공격은 리더만 노리고, 막는 쪽이 자기 유닛으로 막을지 정해요. 마법은 상대 공격 중에도 즉시.',
};

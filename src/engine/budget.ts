// 6절 밸런스: 스탯 예산. 코스트 c 카드의 예산은 2c + 1 (코스트 3 이하 소환수는 +0.5, 설계 2.0).
// 유닛: A + H + K + Σ(E × m) = 예산. 마법: Σ(E × m) = 예산. 장비: 증가 A + H + K + Σ(E × m) = 예산.
import type { Card, Category, Effect, Keyword } from './types';

/** 소환수 물량 보너스: 코스트 3 이하 소환수는 예산 +0.5(싸고 튼튼한 무리) */
export const BEAST_SWARM_MAX_COST = 3;
export const BEAST_SWARM_BONUS = 0.5;
export const budgetFor = (cost: number, category?: Category) => 2 * cost + 1 + (category === 'beast' && cost <= BEAST_SWARM_MAX_COST ? BEAST_SWARM_BONUS : 0);

/** 4.1 키워드 예산 비용 */
export const KEYWORD_COST: Record<Keyword, number> = {
  guard: 1.5,
  charge: 2.5,
  rush: 1,
  ranged: 1.5,
  barrier: 2,
  lifesteal: 1.5,
  stealth: 2,
  growth: 2,
};

export const isUnit = (c: Category) => c === 'character' || c === 'beast';

const SINGLE = new Set(['self', 'chosenEnemy', 'chosenEnemyUnit', 'chosenAllyUnit', 'randomAllyUnit', 'randomEnemyUnit', 'myLeader', 'enemyLeader', 'randomEnemy']);

/** 6.1 효과 단가표: 효과 1개의 기본 가치 E */
/** 주사위 효과의 기대값(1d6 = 3.5) */
export const diceEV = (count: number, sides: number) => (count * (sides + 1)) / 2;
/** 주사위 효과는 기대값 × 0.9로 계산합니다(운에 기대는 만큼 조금 싸게) */
export const DICE_VALUE_RATE = 0.9;

export function effectBaseValue(e: Effect): number {
  const n = e.action === 'rollDamage' ? diceEV(e.amount, e.amount2 ?? 6) * DICE_VALUE_RATE : e.amount;
  switch (e.action) {
    case 'damage':
    case 'rollDamage':
      if (e.target === 'allEnemyUnits') return 3 * n;
      if (e.target === 'chosenEnemy' || e.target === 'chosenEnemyUnit') return 1.5 * n;
      return 1 * n;
    case 'heal':
      return 0.5 * n;
    case 'draw':
      return 2 * n;
    case 'buff': {
      const pts = n + (e.amount2 ?? 0);
      if (e.target === 'allAllyUnits' || e.target === 'allyTagUnits') return pts * 2.5;
      return pts;
    }
    case 'debuff':
      return SINGLE.has(e.target) ? n : n * 2.5;
    case 'summon':
      return n * ((e.amount2 ?? 1) + (e.amount3 ?? 1) + 0.5);
    case 'freeze':
      return e.target === 'allEnemyUnits' ? 4 : 1.5;
    case 'grantBarrier':
      return e.target === 'allAllyUnits' ? 5 : 2;
    case 'bounce':
      return 2.5;
    case 'destroy':
      return 8;
    case 'gainEther':
      return 1.5 * n;
    case 'armor':
      return n;
  }
}

/** 조건 배율 m: 연쇄 0.7, 공명 0.6, 함께 0.6, 잔향 0.8, 무조건 1 */
export function effectMultiplier(e: Effect): number {
  let m = 1;
  if (e.trigger === 'death') m *= 0.8;
  if (e.condition.type === 'allyTag') m *= 0.6;
  // 턴 시작/종료 반복 효과는 평균 2턴 지속으로 봅니다.
  if (e.trigger === 'turnStart' || e.trigger === 'turnEnd') m *= 2;
  return m;
}

export const effectValue = (e: Effect) => effectBaseValue(e) * effectMultiplier(e);

export function keywordCost(keywords: Keyword[]): number {
  return keywords.reduce((s, k) => s + KEYWORD_COST[k], 0);
}

/** 카드가 실제로 쓴 예산 */
export function spentBudget(card: Pick<Card, 'category' | 'attack' | 'health' | 'keywords' | 'effects'>): number {
  const e = card.effects.reduce((s, x) => s + effectValue(x), 0);
  const k = keywordCost(card.keywords);
  if (card.category === 'spell') return e;
  return card.attack + card.health + k + e;
}

export function statLimits(cost: number) {
  return { maxAttack: cost + 3, maxHealth: 2 * cost + 3 };
}

export interface BudgetCheck {
  ok: boolean;
  budget: number;
  spent: number;
  diff: number;
  problems: string[];
}

/** 밸런서 검산: 예산 ±0.5 이내, 스탯 한도 확인 */
export function checkBudget(card: Pick<Card, 'category' | 'cost' | 'attack' | 'health' | 'keywords' | 'effects'>): BudgetCheck {
  const budget = budgetFor(card.cost, card.category);
  const spent = spentBudget(card);
  const diff = spent - budget;
  const problems: string[] = [];
  if (diff > 0.5) problems.push(`예산 초과 (${spent.toFixed(1)} / ${budget})`);
  if (diff < -1) problems.push(`예산 미달 (${spent.toFixed(1)} / ${budget})`);
  if (isUnit(card.category)) {
    const { maxAttack, maxHealth } = statLimits(card.cost);
    if (card.attack > maxAttack) problems.push(`공격력 한도 ${maxAttack} 초과`);
    if (card.health < 1) problems.push('체력은 1 이상');
    if (card.health > maxHealth) problems.push(`체력 한도 ${maxHealth} 초과`);
  }
  return { ok: problems.length === 0, budget, spent, diff, problems };
}

/**
 * 6.3 자동 조정: 키워드와 효과를 뺀 나머지 예산을 공격 성향(aggression)에 따라 공격/체력으로 나눕니다.
 * 소수점은 내림. 한도를 넘으면 반대 스탯으로 옮기고, 예산이 모자라면 효과 → 키워드 순으로 덜어냅니다.
 */
export function allocateStats(
  category: Category,
  cost: number,
  keywords: Keyword[],
  effects: Effect[],
  aggression: number,
): { attack: number; health: number; keywords: Keyword[]; effects: Effect[] } {
  const kws = [...keywords];
  const effs = [...effects];
  const budget = budgetFor(cost, category);
  const fixed = () => keywordCost(kws) + effs.reduce((s, e) => s + effectValue(e), 0);

  if (category === 'spell') {
    return { attack: 0, health: 0, keywords: [], effects: effs };
  }

  const minRemain = isUnit(category) ? 1 : 0;
  while (budget - fixed() < minRemain && (effs.length || kws.length)) {
    if (effs.length) effs.pop();
    else kws.pop();
  }
  const remain = Math.max(0, budget - fixed());
  const a = Math.min(1, Math.max(0, aggression));

  if (!isUnit(category)) {
    // 장비: 증가량, 최소 체력 제약 없음
    const attack = Math.floor(remain * a);
    const health = Math.floor(remain - attack);
    return { attack, health, keywords: kws, effects: effs };
  }

  const { maxAttack, maxHealth } = statLimits(cost);
  let attack = Math.floor(remain * a);
  let health = Math.floor(remain - attack);
  if (health < 1) {
    attack -= 1 - health;
    health = 1;
  }
  if (attack > maxAttack) {
    health += attack - maxAttack;
    attack = maxAttack;
  }
  if (health > maxHealth) {
    attack = Math.min(maxAttack, attack + (health - maxHealth));
    health = maxHealth;
  }
  attack = Math.max(0, attack);
  return { attack, health, keywords: kws, effects: effs };
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 초보자 힌트: 지금 판 상황에서 알아 두면 좋은 것을 중요한 순서로 골라 줍니다.
import { alive, other, RULES, skillCost, type BattleState, type Side } from './battle';
import { previewStrike, threatMap } from './predict';
import { SKILLS } from './skills';

export interface Hint {
  icon: string;
  text: string;
  /** 높을수록 먼저 */
  weight: number;
}

export function battleHints(state: BattleState, side: Side = 0): Hint[] {
  const me = state.sides[side];
  const foe = state.sides[other(side)];
  const hints: Hint[] = [];
  const add = (weight: number, icon: string, text: string) => hints.push({ icon, text, weight });

  if (state.round === 1) {
    add(50, '💡', '첫 라운드는 기세가 0이라 필살기를 못 써요. 집중하면 기세 +2와 다음 공격 +3을 함께 얻어요.');
  }

  // 쓰러뜨릴 수 있는 공격
  me.stage.forEach((u, i) => {
    if (!alive(u) || u.bound) return;
    foe.stage.forEach((e, j) => {
      if (!alive(e)) return;
      const p = previewStrike(state, side, i, { kind: 'attack', target: j });
      if (p?.kills) add(90, '🎯', `${u.hero.name}의 공격이면 ${e.hero.name}을(를) 쓰러뜨릴 수 있어요(예상 ${p.damage}). 상대가 막을 수도 있으니 두 명이 함께 노리면 더 확실해요.`);
    });
  });

  // 위험한 아군
  const threat = threatMap(state, side);
  me.stage.forEach((u) => {
    if (!alive(u)) return;
    const t = threat.get(u.uid) ?? 0;
    if (t >= u.hp) add(85, '⚠️', `${u.hero.name}은(는) 상대가 몰아치면 이번 라운드에 쓰러질 수 있어요(최대 ${t}). 막기나 교대를 생각해 보세요.`);
  });

  foe.stage.forEach((e) => {
    if (!alive(e)) return;
    if (e.charged) add(70, '✦', `상대 ${e.hero.name}이(가) 지난 라운드에 집중해서 다음 공격이 +3 세요. 막기로 받아치기 좋아요.`);
    if (e.guardStreak > 0) add(55, '💤', `상대 ${e.hero.name}은(는) 연속으로 막아 지쳤어요. 이번에 막아도 절반만 막아요.`);
    if (foe.momentum >= skillCost(e)) {
      const sk = SKILLS[e.hero.skill];
      add(60, '⚡', `상대 기세가 ${foe.momentum}이라 ${e.hero.name}의 ${sk.icon}${sk.name}(${sk.text})이(가) 나올 수 있어요.`);
    }
  });

  me.stage.forEach((u) => {
    if (!alive(u)) return;
    if (me.momentum >= skillCost(u)) {
      const sk = SKILLS[u.hero.skill];
      add(45, '★', `기세가 ${me.momentum}이라 ${u.hero.name}의 ${sk.icon}${sk.name}을(를) 쓸 수 있어요: ${sk.text}`);
    }
    if (u.guardStreak > 0) add(40, '💤', `${u.hero.name}은(는) 지난 라운드에 막아서, 이번에 또 막으면 절반만 막아요.`);
    if (u.hp / u.maxHp < 0.35 && alive(me.bench) && me.bench.hp / me.bench.maxHp > 0.6) add(65, '↔', `${u.hero.name}의 HP가 적어요. 교대하면 ${me.bench.hero.name}이(가) 들어오며 등장기를 쓰고, ${u.hero.name}은(는) 대기석에서 라운드마다 HP +${RULES.benchHeal} 회복해요.`);
  });

  if (RULES.lastStand && me.ko >= RULES.koToWin - 1) add(55, '🔥', `한 명만 더 쓰러지면 져요. 대신 배수진으로 모든 공격이 +${RULES.lastStand} 세졌어요.`);
  if (RULES.lastStand && foe.ko >= RULES.koToWin - 1) add(52, '⚠', `상대가 배수진이라 상대 공격이 +${RULES.lastStand} 세졌어요. 막기를 생각해 보세요.`);
  if (state.round === RULES.climaxRound - 1) add(50, '🔥', `다음 라운드부터 클라이맥스라 모든 공격이 +1 세져요.`);
  if (state.round >= RULES.maxRounds - 2) add(50, '⏱', `${RULES.maxRounds}라운드가 끝나면 남은 HP 합으로 승부가 나요.`);
  if (me.momentum === 0 && state.round > 1) add(20, '💡', '기세가 없어요. 집중하면 기세 +2(책략은 +3)를 얻어요.');
  add(10, '💡', '같은 적을 두 명이 이어서 때리면 두 번째 공격부터 +1(연계), 태그가 같은 이웃이면 +2(인연)예요.');
  add(9, '💡', '상대가 막을 것 같으면 집중으로 힘을 모으고, 상대가 집중했으면 막기로 받아치세요.');

  return hints.sort((a, b) => b.weight - a.weight);
}

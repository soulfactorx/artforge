// SPDX-License-Identifier: AGPL-3.0-or-later
// 용어 풀이: 카드 상세보기에서 키워드·발동 시점·주사위·역전 용어를 눌러 설명을 봅니다.
import { KEYWORD_ICON, KEYWORD_LABEL, KEYWORD_RULE } from './labels';
import { COMEBACK_HP_GAP, comebackGap, comebackLow, MODULES, type Comeback } from './modules';
import type { Card, Rules, Trigger } from './types';

export interface Term {
  id: string;
  label: string;
  text: string;
  /** 칩 색 구분 */
  kind: 'keyword' | 'trigger' | 'dice' | 'rule';
}

const TRIGGER_TERM: Record<Trigger, Term> = {
  play: { id: 't-play', label: '등장', kind: 'trigger', text: '이 카드를 내서 전장에 나올 때 한 번 일어납니다.' },
  death: { id: 't-death', label: '잔향', kind: 'trigger', text: '이 유닛이 쓰러질 때 한 번 일어납니다.' },
  turnStart: { id: 't-start', label: '내 턴 시작', kind: 'trigger', text: '전장에 있는 동안 내 턴이 시작될 때마다 일어납니다.' },
  turnEnd: { id: 't-end', label: '내 턴 종료', kind: 'trigger', text: '전장에 있는 동안 내 턴이 끝날 때마다 일어납니다.' },
};

export const TERM_ALLY_TAG: Term = {
  id: 'ally-tag',
  label: '함께[태그]',
  kind: 'trigger',
  text: '같은 태그(예: [고양이], [바다])를 가진 다른 아군 유닛이 보드에 있을 때만 일어납니다. 같은 앨범 사진끼리 모으면 강해집니다.',
};

export const TERM_DICE: Term = {
  id: 'dice',
  label: '🎲 주사위 피해',
  kind: 'dice',
  text: '굴린 값만큼 피해를 줍니다. 1d6은 6면 주사위 1개(1~6, 평균 3.5), 2d6은 2개를 굴려 더한 값(2~12, 평균 7)이에요. 굴림은 게임 시드로 정해져서 되돌리기·이어하기를 해도 같고, AI도 미리 보지 못합니다. 예산은 기대값 × 0.9로 계산해요.',
};

/** 카드에 쓰인 용어(키워드, 발동 시점, 동료 조건, 주사위 효과) */
export function cardTerms(card: Card): Term[] {
  const out: Term[] = card.keywords.map((k) => ({ id: `k-${k}`, label: `${KEYWORD_ICON[k]} ${KEYWORD_LABEL[k]}`, kind: 'keyword' as const, text: KEYWORD_RULE[k] }));
  const isSpell = card.category === 'spell';
  const seen = new Set(out.map((t) => t.id));
  const add = (t: Term) => {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  };
  for (const e of card.effects) {
    if (!isSpell) add(TRIGGER_TERM[e.trigger]);
    if (e.condition.type === 'allyTag') add(TERM_ALLY_TAG);
    if (e.action === 'rollDamage') add(TERM_DICE);
  }
  return out;
}

/** 대전 규칙에 켜진 주사위 모듈과 역전 보정 */
export function ruleTerms(rules: Rules): Term[] {
  const out: Term[] = [];
  for (const m of rules.modules ?? []) {
    const def = MODULES[m.id];
    if (!def) continue;
    out.push({ id: `m-${m.id}`, label: `🎲 ${def.name}`, kind: 'dice', text: def.summary });
    if (m.id === 'mult-dice') {
      const c: Comeback = m.comeback ?? 'normal';
      if (c !== 'off') {
        out.push({
          id: 'comeback-strike',
          label: '⚡ 역전 일격',
          kind: 'rule',
          text: `코스트가 ${comebackGap(c)} 이상 낮은 유닛이 최대 눈을 굴리고 강한 쪽이 ${comebackLow(c)} 이하를 굴리면, 강한 유닛을 바로 쓰러뜨립니다(방벽이 있으면 방벽만 깨요). 열세인 쪽은 높은 눈에서 더 큰 배율(최대 ×3)을 받습니다.`,
        });
        out.push({
          id: 'comeback-dice',
          label: '🍀 역전 주사위',
          kind: 'rule',
          text: `내 리더 체력이 상대보다 ${COMEBACK_HP_GAP} 이상 낮으면 배율 주사위를 두 번 굴려 높은 값을 씁니다.`,
        });
      }
    }
  }
  return out;
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 명령 예상치. 실제 엔진(resolveRound)을 가정한 상대 명령으로 미리 돌려서 숫자를 뽑습니다.
// 상대가 실제로 무엇을 할지는 모르므로 "상대가 아무것도 안 할 때"와 "상대가 막을 때"를 함께 보여 줍니다.
import { alive, other, resolveRound, type BattleEvent, type BattleState, type Order, type Orders, type Side } from './battle';

const rest = (n: number): Orders => Array.from({ length: n }, () => ({ kind: 'rest' }) as Order);

function run(state: BattleState, side: Side, mine: Orders, theirs: Orders) {
  const pair: [Orders, Orders] = side === 0 ? [mine, theirs] : [theirs, mine];
  return resolveRound(state, pair[0], pair[1]);
}

export interface StrikePreview {
  /** 상대가 아무것도 안 할 때 대상이 받는 피해 */
  damage: number;
  tags: string[];
  /** 이 공격만으로 쓰러뜨리는지 */
  kills: boolean;
  /** 대상이 스스로 막으면 받는 피해와 내가 받는 반격 */
  guarded?: { damage: number; counter: number };
  /** 대상이 원래 칸이 아니라 다른 캐릭터로 바뀌는 경우(도발, 빈칸) */
  targetUid?: string;
}

function hitsOn(events: BattleEvent[], uid: string, from: string) {
  let dmg = 0;
  let counter = 0;
  const tags: string[] = [];
  let target: string | undefined;
  for (const e of events) {
    if (e.t === 'hit' && e.from.uid === from) {
      target = e.to.uid;
      if (e.reflected) counter += e.amount;
      else dmg += e.amount;
      for (const t of e.tags) if (!tags.includes(t)) tags.push(t);
    }
    if (e.t === 'damage' && e.from.uid === from) {
      if (e.to.uid === uid) dmg += e.amount;
    }
    if (e.t === 'counter' && e.to.uid === from) counter += e.amount;
  }
  return { dmg, counter, tags, target };
}

/** 한 캐릭터의 공격·필살기 하나를 다른 아군은 쉬고 상대도 쉰다고 가정해 미리 계산 */
export function previewStrike(state: BattleState, side: Side, slot: number, order: Order): StrikePreview | null {
  const me = state.sides[side];
  const foe = state.sides[other(side)];
  const u = me.stage[slot];
  if (!alive(u) || (order.kind !== 'attack' && order.kind !== 'skill')) return null;
  const tslot = 'target' in order && order.target !== undefined ? order.target : -1;
  const mine = rest(me.stage.length);
  mine[slot] = order;
  const base = run(state, side, mine, rest(foe.stage.length));
  const tUnit = tslot >= 0 ? foe.stage[tslot] : null;
  const r = hitsOn(base.report.events, tUnit?.uid ?? '', u.uid);
  const targetUid = r.target ?? tUnit?.uid;
  const tgt = targetUid ? foe.stage.find((x) => x?.uid === targetUid) : null;
  const preview: StrikePreview = { damage: r.dmg, tags: r.tags, kills: !!tgt && r.dmg >= tgt.hp, targetUid };
  // 대상이 스스로 막는 경우
  if (tgt) {
    const ts = foe.stage.findIndex((x) => x?.uid === tgt.uid);
    const theirs = rest(foe.stage.length);
    if (!tgt.bound) theirs[ts] = { kind: 'guard', target: ts };
    const g = run(state, side, mine, theirs);
    const gr = hitsOn(g.report.events, tgt.uid, u.uid);
    if (gr.dmg !== r.dmg || gr.counter) preview.guarded = { damage: gr.dmg, counter: gr.counter };
  }
  return preview;
}

export interface RoundPreview {
  /** 상대가 쉰다고 가정했을 때 라운드 뒤 HP */
  hp: Map<string, number>;
  momentum: [number, number];
}

/** 지금까지 정한 내 명령 전체를 상대가 쉰다고 가정해 돌린 결과 */
export function previewRound(state: BattleState, side: Side, orders: Orders): RoundPreview {
  const me = state.sides[side];
  const mine = me.stage.map((u, i) => (alive(u) ? (orders[i] ?? { kind: 'rest' }) : null)) as Orders;
  const r = run(state, side, mine, rest(state.sides[other(side)].stage.length)).state;
  const hp = new Map<string, number>();
  for (const sd of r.sides) for (const u of [...sd.stage, sd.bench, ...sd.fallen]) if (u) hp.set(u.uid, u.hp);
  return { hp, momentum: [r.sides[0].momentum, r.sides[1].momentum] };
}

/** 각 아군이 이번 라운드 받을 수 있는 최대 피해(상대 무대 전원이 그 캐릭터만 공격한다고 가정) */
export function threatMap(state: BattleState, side: Side): Map<string, number> {
  const foeSide = other(side);
  const foe = state.sides[foeSide];
  const me = state.sides[side];
  const out = new Map<string, number>();
  me.stage.forEach((u, i) => {
    if (!alive(u)) return;
    const theirs = foe.stage.map((e) => (alive(e) && !e.bound ? ({ kind: 'attack', target: i } as Order) : ({ kind: 'rest' } as Order)));
    const r = run(state, foeSide, theirs, rest(me.stage.length));
    let dmg = 0;
    for (const e of r.report.events) if ((e.t === 'hit' && !e.reflected && e.to.uid === u.uid) || (e.t === 'damage' && e.to.uid === u.uid)) dmg += e.amount;
    out.set(u.uid, dmg);
  });
  return out;
}

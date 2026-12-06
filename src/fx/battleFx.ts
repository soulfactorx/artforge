// SPDX-License-Identifier: AGPL-3.0-or-later
// 대전 상태 변화(이전 → 다음)를 보고 이펙트·사운드를 고릅니다.
// 게임 엔진은 건드리지 않고, 화면에 보이는 결과만 연출합니다.
import type { GameAction, GameState, PlayerId, Unit } from '../engine/game';
import type { Card, Element } from '../engine/types';
import { ELEMENT_COLOR } from '../engine/labels';
import type { CardFx } from '../store/store';
import type { Settings } from '../store/settings';
import { burst, EFFECT_IDS, floatText, lunge, shake, type EffectId } from './effects';
import { playSound, SOUND_IDS, type SoundId, type UiSound } from './sound';

const ELEMENT_FX: Record<Element, EffectId> = {
  fire: 'fire',
  water: 'ice',
  forest: 'heal',
  light: 'light',
  shadow: 'shadow',
  steel: 'impact',
  neutral: 'magic',
};
const ELEMENT_SOUND: Record<Element, SoundId> = {
  fire: 'fire',
  water: 'ice',
  forest: 'heal',
  light: 'light',
  shadow: 'shadow',
  steel: 'metal',
  neutral: 'magic',
};

/** 카드 종류·속성에 따른 기본 이펙트와 사운드 */
export function defaultFx(card: Pick<Card, 'category' | 'element' | 'source'>): { effect: EffectId; sound: SoundId } {
  if (card.source === 'token') return { effect: 'impact', sound: 'punch' };
  switch (card.category) {
    case 'character':
      return { effect: 'slash', sound: 'slash' };
    case 'beast':
      return { effect: 'claw', sound: 'claw' };
    case 'equipment':
      return { effect: 'sparkle', sound: 'metal' };
    case 'spell':
      return { effect: ELEMENT_FX[card.element], sound: ELEMENT_SOUND[card.element] };
  }
}

/** 카드별 설정이 있으면 그것을, 없으면 기본값 */
export function resolveFx(card: Card, custom: Record<string, CardFx>): { effect: EffectId; sound: SoundId } {
  const d = defaultFx(card);
  const c = custom[card.id];
  const effect = c?.effect && (EFFECT_IDS as readonly string[]).includes(c.effect) ? (c.effect as EffectId) : d.effect;
  const sound = c?.sound && (SOUND_IDS as readonly string[]).includes(c.sound) ? (c.sound as SoundId) : d.sound;
  return { effect, sound };
}

export type Rects = Map<string, DOMRect>;
const unitKey = (uid: string) => `U${uid}`;
const leaderKey = (p: PlayerId) => `L${p}`;

/** 보드 안의 유닛·리더 위치를 기록(죽어서 사라진 유닛 자리를 알기 위해) */
// 스크롤해도 맞도록 문서 좌표로 저장하고, 꺼낼 때 화면 좌표로 바꿉니다
const toDoc = (r: DOMRect) => new DOMRect(r.left + scrollX, r.top + scrollY, r.width, r.height);
const toView = (r: DOMRect) => new DOMRect(r.left - scrollX, r.top - scrollY, r.width, r.height);

export function captureRects(root: HTMLElement | null, into: Rects) {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('[data-uid]').forEach((el) => into.set(unitKey(el.dataset.uid!), toDoc(el.getBoundingClientRect())));
  root.querySelectorAll<HTMLElement>('[data-leader]').forEach((el) => into.set(leaderKey(Number(el.dataset.leader) as PlayerId), toDoc(el.getBoundingClientRect())));
}

function units(s: GameState) {
  const m = new Map<string, Unit>();
  for (const p of s.players) for (const u of [...p.front, ...p.back]) if (u) m.set(u.uid, u);
  return m;
}

const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export interface FxContext {
  root: HTMLElement | null;
  rects: Rects;
  settings: Settings;
  cardFx: Record<string, CardFx>;
  /** 이긴 쪽 효과음 기준(사람 시점) */
  me: PlayerId;
  /** 숫자 표시 배율(제물 소환형 500) */
  scale?: number;
}

/** 이전 상태에서 다음 상태로 바뀔 때의 연출. action은 이번 변화를 만든 행동(모르면 undefined) */
export function playBattleFx(prev: GameState, next: GameState, action: GameAction | undefined, ctx: FxContext) {
  const { root, rects, settings: st, cardFx } = ctx;
  const visual = st.effects;
  const power = st.fxIntensity;
  const sfx = (id: SoundId | UiSound) => st.sound && playSound(id, st.volume);
  const elOf = (k: string) => {
    if (!root) return null;
    return k.startsWith('U') ? root.querySelector(`[data-uid="${CSS.escape(k.slice(1))}"]`) : root.querySelector(`[data-leader="${k.slice(1)}"]`);
  };
  const cached = (k: string) => {
    const r = rects.get(k);
    return r ? toView(r) : null;
  };
  const rectOf = (k: string) => elOf(k)?.getBoundingClientRect() ?? cached(k);

  const before = units(prev);
  const after = units(next);
  const actor = prev.current;

  // 1) 행동 자체의 연출(공격 돌진, 카드 사용) — 맞는 순간까지의 지연을 계산
  let hitAt = 0;
  let mainFx: { effect: EffectId; sound: SoundId; color: string; at: string | null } | null = null;
  if (action?.type === 'attack') {
    const att = before.get(action.uid);
    const tk = action.target.kind === 'leader' ? leaderKey(action.target.player) : unitKey(action.target.uid);
    const from = rectOf(unitKey(action.uid));
    const to = rectOf(tk);
    if (att && from && to && visual) hitAt = lunge(elOf(unitKey(action.uid)), to, from, Math.round(60 + 40 * power));
    if (att) mainFx = { ...resolveFx(att.card, cardFx), color: ELEMENT_COLOR[att.card.element], at: tk };
  } else if (action?.type === 'play') {
    const hc = prev.players[actor].hand.find((h) => h.iid === action.iid);
    if (hc) {
      const fx = resolveFx(hc.card, cardFx);
      const color = ELEMENT_COLOR[hc.card.element];
      const summoned = [...after.values()].find((u) => !before.has(u.uid) && u.owner === actor && u.card.id === hc.card.id);
      if (hc.card.category === 'character' || hc.card.category === 'beast') {
        // 등장: 반짝임 + 소환음(카드별 사운드를 정했으면 그것)
        const custom = cardFx[hc.card.id];
        mainFx = { effect: custom?.effect ? fx.effect : 'sparkle', sound: custom?.sound ? fx.sound : 'summon', color, at: summoned ? unitKey(summoned.uid) : null };
      } else {
        const tk = action.target ? (action.target.kind === 'leader' ? leaderKey(action.target.player) : unitKey(action.target.uid)) : null;
        mainFx = { ...fx, color, at: tk };
        hitAt = 120;
      }
    }
  } else if (action?.type === 'skill') {
    const tk = action.target ? (action.target.kind === 'leader' ? leaderKey(action.target.player) : unitKey(action.target.uid)) : leaderKey(actor);
    mainFx = { effect: ELEMENT_FX[prev.players[actor].leader.element], sound: 'magic', color: ELEMENT_COLOR[prev.players[actor].leader.element], at: tk };
    hitAt = 120;
  } else if (action?.type === 'evolve') {
    const u = after.get(action.uid);
    mainFx = { effect: 'light', sound: 'light', color: u ? ELEMENT_COLOR[u.card.element] : '#fff3b0', at: unitKey(action.uid) };
  } else if (action?.type === 'set') {
    sfx('play');
  } else if (action?.type === 'endTurn') {
    sfx('turn');
  }

  // 2) 맞는 순간: 피해·회복 숫자, 번쩍임, 흔들림, 죽음
  type Hit = { k: string; delta: number };
  const hits: Hit[] = [];
  for (const [uid, u] of before) {
    const n = after.get(uid);
    if (n && n.health !== u.health) hits.push({ k: unitKey(uid), delta: n.health - u.health });
  }
  for (const p of [0, 1] as PlayerId[]) {
    const d = next.players[p].hp + next.players[p].armor - (prev.players[p].hp + prev.players[p].armor);
    if (d) hits.push({ k: leaderKey(p), delta: d });
  }
  const dead = [...before.keys()].filter((uid) => !after.has(uid));
  const deadRects = dead.map((uid) => cached(unitKey(uid)));

  const impact = () => {
    if (mainFx) {
      // 대상이 없는 주문(전체 효과 등)은 피해 입은 곳마다, 그마저 없으면 상대 리더 쪽에
      const spots = mainFx.at ? [mainFx.at] : hits.length ? hits.map((h) => h.k).slice(0, 6) : action?.type === 'play' ? [leaderKey((1 - actor) as PlayerId)] : [];
      if (visual)
        for (const k of spots) {
          const r = rectOf(k);
          if (r) {
            const c = center(r);
            burst(mainFx.effect, c.x, c.y, mainFx.color, power * (spots.length > 2 ? 0.7 : 1));
          }
        }
      if (mainFx.sound !== 'none') sfx(mainFx.sound);
    }
    let biggest = 0;
    for (const h of hits) {
      const r = rectOf(h.k);
      if (!r) continue;
      const c = center(r);
      const el = elOf(h.k);
      if (h.delta < 0) {
        biggest = Math.max(biggest, -h.delta);
        if (visual) {
          floatText(c.x, c.y, `${h.delta * (ctx.scale ?? 1)}`, -h.delta >= 5 ? 'big' : 'dmg');
          if (el) {
            el.classList.remove('flash');
            void (el as HTMLElement).offsetWidth;
            el.classList.add('flash');
            setTimeout(() => el.classList.remove('flash'), 300);
            if (st.screenShake) shake(el, Math.min(2, 0.4 + -h.delta / 5) * power);
          }
        }
      } else if (visual) {
        floatText(c.x, c.y, `+${h.delta * (ctx.scale ?? 1)}`, 'heal');
        if (!mainFx || mainFx.at !== h.k) burst('heal', c.x, c.y, '#7dffa0', 0.6 * power);
      }
    }
    if (biggest >= 5) {
      sfx('boom');
      if (visual && st.screenShake) shake(root, Math.min(2.2, biggest / 5) * power);
    } else if (biggest > 0 && (!mainFx || mainFx.sound === 'none')) sfx('hurt');
    if (dead.length) {
      setTimeout(() => sfx('death'), 120);
      if (visual)
        deadRects.forEach((r) => {
          if (!r) return;
          const c = center(r);
          burst('shadow', c.x, c.y, '#888', 0.7 * power);
          burst('sparkle', c.x, c.y, '#ffffff', 0.5 * power);
        });
    }
  };
  if (hitAt > 0) setTimeout(impact, hitAt);
  else impact();

  // 3) 승패
  if (next.winner !== null && prev.winner === null) setTimeout(() => sfx(next.winner === ctx.me ? 'win' : next.winner === 'draw' ? 'turn' : 'lose'), 500);
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 컬렉션 일괄 작업: 카테고리 바꾸기, 태그, 덱에 넣기(규칙의 장수·같은 카드 제한 지킴)
import { designCard } from './designer';
import type { Card, Category, Deck, Rules } from './types';

/** 같은 공식으로 카테고리만 바꿔 다시 계산합니다. 공식 입력값이 없는 옛 카드는 null */
export function recategorize(card: Card, category: Category): Card | null {
  if (card.category === category) return card;
  const traits = card.origin?.traits;
  if (!traits || card.land) return null;
  const opts = { ...(card.origin?.opts ?? {}), keywords: undefined, cost: undefined };
  const t = { ...traits, category, name: card.name, flavor: card.flavor };
  const c = designCard(t, opts, {
    id: card.id,
    source: card.source,
    image: card.image,
    emoji: card.emoji,
    createdAt: card.createdAt,
    origin: { ...card.origin!, traits: t, opts },
  });
  c.tags = card.tags;
  c.privateOnly = card.privateOnly;
  if (card.privacy) c.privacy = card.privacy;
  return c;
}

export function cleanTag(raw: string): string {
  return raw.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
}

export function addTag(card: Card, tag: string): Card {
  const t = cleanTag(tag);
  if (!t || card.tags.includes(t)) return card;
  return { ...card, tags: [...card.tags, t].slice(0, 5) };
}

export function removeTag(card: Card, tag: string): Card {
  return card.tags.includes(tag) ? { ...card, tags: card.tags.filter((x) => x !== tag) } : card;
}

export interface DeckAddResult {
  deck: Deck;
  added: number;
  /** 같은 카드 제한에 걸림 */
  limited: number;
  /** 덱이 가득 참 */
  full: number;
  /** 규칙에서 금지된 카테고리 */
  banned: number;
}

/** 고른 카드를 한 장씩 덱에 넣습니다 */
export function addCardsToDeck(deck: Deck, cards: Card[], rules: Rules): DeckAddResult {
  const ids = [...deck.cardIds];
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const r = { added: 0, limited: 0, full: 0, banned: 0 };
  for (const c of cards) {
    if (c.land) continue;
    if (rules.bannedCategories?.includes(c.category)) {
      r.banned++;
      continue;
    }
    const limit = c.rarity === 'legendary' ? 1 : rules.copies;
    if ((counts.get(c.id) ?? 0) >= limit) {
      r.limited++;
      continue;
    }
    if (ids.length >= rules.deckSize) {
      r.full++;
      continue;
    }
    ids.push(c.id);
    counts.set(c.id, (counts.get(c.id) ?? 0) + 1);
    r.added++;
  }
  return { deck: r.added ? { ...deck, cardIds: ids, updatedAt: Date.now() } : deck, ...r };
}

import { BUILTIN_PRESETS } from '../data/presets';
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../data/samples';
import { SAMPLE_DECKS } from '../data/sampleDecks';
import type { Card, Deck, LeaderDef, RulePreset } from '../engine/types';
import type { AppState } from '../store/store';
import { PERSONAS, type Persona } from '../ai/personas';

export function allCards(app: AppState): Card[] {
  return [...app.cards, ...SAMPLE_CARDS];
}

export function cardMap(app: AppState): Map<string, Card> {
  return new Map(allCards(app).map((c) => [c.id, c]));
}

export function allLeaders(app: AppState): LeaderDef[] {
  return [...SAMPLE_LEADERS, ...app.leaders];
}

export function allPresets(app: AppState): RulePreset[] {
  return [...BUILTIN_PRESETS, ...app.presets];
}

/** 내 덱 + 샘플 덱 */
export function allDecks(app: AppState): Deck[] {
  return [...app.decks, ...SAMPLE_DECKS];
}

/** 기본 플레이어(프리셋) + 내 플레이어 */
export function allPlayers(app: AppState): Persona[] {
  return [...PERSONAS, ...app.players];
}

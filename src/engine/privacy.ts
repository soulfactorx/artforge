// SPDX-License-Identifier: AGPL-3.0-or-later
// '개인용' 표시: AI 판단 근거를 남기고, 사용자가 확인해서 떼거나 직접 붙일 수 있게.
// 개인용 카드는 공개 공유·랭크전에서 빠질 대상이며, 혼자 쓰는 데는 제한이 없습니다.
import type { Card } from './types';

export type PrivacyReason = 'face' | 'logo' | 'character' | 'artwork' | 'personal' | 'other';
export const PRIVACY_REASONS: PrivacyReason[] = ['face', 'logo', 'character', 'artwork', 'personal', 'other'];
/** AI가 고를 수 있는 사유('기타'는 사용자 직접 입력용) */
export const AI_PRIVACY_REASONS: PrivacyReason[] = ['face', 'logo', 'character', 'artwork', 'personal'];
export const PRIVACY_REASON_LABEL: Record<PrivacyReason, string> = {
  face: '다른 사람 얼굴',
  logo: '브랜드 로고·상표',
  character: '기존 작품 캐릭터',
  artwork: '다른 사람의 그림·사진',
  personal: '개인 정보(이름표·번호판·주소 등)',
  other: '기타',
};
export const PRIVACY_NOTE_MAX = 100;

export interface CardPrivacy {
  /** 마지막으로 표시를 정한 쪽 */
  by: 'ai' | 'user';
  reasons: PrivacyReason[];
  /** 사용자가 적은 사유 */
  note?: string;
  /** AI 판단 기록(사용자가 떼거나 바꿔도 남겨 둠) */
  ai?: { flagged: boolean; reasons: PrivacyReason[]; note: string; model?: string };
  at: number;
}

const clean = (s: unknown, max: number) =>
  typeof s === 'string'
    ? // eslint-disable-next-line no-control-regex
      [...s.replace(/[\u0000-\u001f\u007f​‎‏‪-‮⁦-⁩<>]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('')
    : '';
const reasonsOf = (v: unknown, allowed: PrivacyReason[]) =>
  Array.isArray(v) ? [...new Set(v.filter((r): r is PrivacyReason => allowed.includes(r as PrivacyReason)))] : [];

/** 비전 모델 결과 → 표시 정보 */
export function privacyFromVision(flagged: boolean, reasons: PrivacyReason[], note: string, model?: string): CardPrivacy {
  const rs = reasonsOf(reasons, AI_PRIVACY_REASONS);
  return { by: 'ai', reasons: flagged ? rs : [], ai: { flagged, reasons: rs, note: clean(note, PRIVACY_NOTE_MAX), model }, at: Date.now() };
}

/** 사용자가 직접 개인용으로 표시(사유 하나 이상 또는 직접 입력) */
export function markPrivate<T extends Pick<Card, 'privateOnly' | 'privacy'>>(card: T, reasons: PrivacyReason[], note = ''): T {
  const n = clean(note, PRIVACY_NOTE_MAX);
  let rs = reasonsOf(reasons, PRIVACY_REASONS);
  if (n && !rs.length) rs = ['other'];
  if (!rs.length) rs = ['other'];
  return { ...card, privateOnly: true, privacy: { by: 'user', reasons: rs, note: n || undefined, ai: card.privacy?.ai, at: Date.now() } };
}

/** 사용자가 확인하고 표시를 뗌. AI 판단 기록은 남깁니다 */
export function clearPrivate<T extends Pick<Card, 'privateOnly' | 'privacy'>>(card: T): T {
  return { ...card, privateOnly: undefined, privacy: { by: 'user', reasons: [], ai: card.privacy?.ai, at: Date.now() } };
}

/** 파일에서 읽은 값 검사(없거나 이상하면 버림) */
export function sanitizePrivacy(v: unknown, privateOnly: boolean): CardPrivacy | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: CardPrivacy = {
    by: o.by === 'ai' ? 'ai' : 'user',
    reasons: privateOnly ? reasonsOf(o.reasons, PRIVACY_REASONS) : [],
    at: typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : Date.now(),
  };
  const note = clean(o.note, PRIVACY_NOTE_MAX);
  if (note && privateOnly) out.note = note;
  if (o.ai && typeof o.ai === 'object' && !Array.isArray(o.ai)) {
    const a = o.ai as Record<string, unknown>;
    out.ai = { flagged: a.flagged === true, reasons: reasonsOf(a.reasons, AI_PRIVACY_REASONS), note: clean(a.note, PRIVACY_NOTE_MAX) };
    const m = clean(a.model, 60);
    if (m) out.ai.model = m;
  }
  return out;
}

/** 표시 사유를 한 줄로 */
export function privacyText(p: CardPrivacy | undefined): string {
  if (!p) return '';
  const rs = p.reasons.filter((r) => r !== 'other' || !p.note).map((r) => PRIVACY_REASON_LABEL[r]);
  if (p.note) rs.push(p.note);
  return rs.join(', ');
}

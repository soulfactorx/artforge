import { describe, expect, it } from 'vitest';
import { clearPrivate, markPrivate, privacyFromVision, privacyText, sanitizePrivacy } from '../src/engine/privacy';
import { parseVisionResult } from '../src/vision/schema';
import { exportCard, validateCard } from '../src/ai/playerPack';
import { designCard } from '../src/engine/designer';

const base = () => designCard({ seed: 9, category: 'beast', element: 'fire', presence: 0.3, aggression: 0.5, uniqueness: 0.4, keywordHints: [], count: 1, tags: ['불'], name: '불여우', flavor: '뜨겁다' }, {}, { id: 'card_p1' });

describe('개인용 표시', () => {
  it('AI 판단 근거를 남기고, 사용자가 떼도 AI 기록은 유지', () => {
    const p = privacyFromVision(true, ['logo', 'face', 'bogus' as never], '왼쪽 위에 음료 브랜드 로고', 'm');
    const c = { ...base(), privateOnly: true, privacy: p };
    expect(privacyText(c.privacy)).toBe('브랜드 로고·상표, 다른 사람 얼굴');
    const off = clearPrivate(c);
    expect(off.privateOnly).toBeUndefined();
    expect(off.privacy?.ai?.note).toContain('로고');
    expect(off.privacy?.by).toBe('user');
  });
  it('직접 표시: 사유 선택·직접 입력, 입력만 있으면 기타', () => {
    const a = markPrivate(base(), [], '친구 사진<script>');
    expect(a.privateOnly).toBe(true);
    expect(a.privacy?.reasons).toEqual(['other']);
    expect(a.privacy?.note).toBe('친구 사진 script');
    const b = markPrivate(base(), ['artwork'], '');
    expect(privacyText(b.privacy)).toBe('다른 사람의 그림·사진');
    expect(markPrivate(base(), [], '').privacy?.reasons).toEqual(['other']);
  });
  it('비전 응답의 사유·근거를 검사해서 읽는다', () => {
    const v = parseVisionResult(JSON.stringify({ category: 'beast', element: 'fire', private_only: true, private_reasons: ['character', 'x'], private_note: '유명 만화 캐릭터 인형' }));
    expect(v.private_reasons).toEqual(['character']);
    expect(v.private_note).toBe('유명 만화 캐릭터 인형');
    const n = parseVisionResult(JSON.stringify({ category: 'beast', element: 'fire', private_only: false, private_reasons: ['face'] }));
    expect(n.private_reasons).toEqual([]);
  });
  it('파일로 주고받을 때 표시 근거도 검사해서 유지', () => {
    const c = markPrivate({ ...base(), privateOnly: true, privacy: privacyFromVision(true, ['face'], '뒤쪽에 행인 얼굴') }, ['face', 'personal'], '');
    const back = validateCard(JSON.parse(JSON.stringify(exportCard(c))), 0);
    expect(back.privateOnly).toBe(true);
    expect(back.privacy?.reasons).toEqual(['face', 'personal']);
    expect(back.privacy?.ai?.note).toBe('뒤쪽에 행인 얼굴');
    expect(sanitizePrivacy('x', true)).toBeUndefined();
    expect(sanitizePrivacy({ reasons: ['face'], note: 'a' }, false)?.reasons).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { traitsFromFormula } from '../src/analysis/formula';
import { normalizeExif, type FileMeta } from '../src/analysis/meta';
import { computeFeatures, dHashFromGray, grayGrid9x8 } from '../src/analysis/pixels';
import { checkBudget } from '../src/engine/budget';
import { designCard } from '../src/engine/designer';
import { parseVisionResult } from '../src/vision/schema';
import { traitsFromVision } from '../src/vision/merge';

/** 단색 배경 위 가운데 원을 그린 합성 이미지 */
function synth(w: number, h: number, bg: [number, number, number], fg: [number, number, number], radius = 0.25) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = (x - w / 2) ** 2 + (y - h / 2) ** 2 < (Math.min(w, h) * radius) ** 2;
      const c = inside ? fg : bg;
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = 255;
    }
  return data;
}

const meta = (over: Partial<FileMeta> = {}): FileMeta => ({
  fileName: 'a.jpg', fileSize: 2_000_000, mimeType: 'image/jpeg', lastModified: Date.UTC(2024, 6, 1), width: 4000, height: 3000, exif: null, ...over,
});

describe('픽셀 분석', () => {
  it('빨간 피사체는 화염, 파란 피사체는 해류', () => {
    const red = computeFeatures(synth(128, 96, [120, 50, 40], [230, 60, 30], 0.4), 128, 96);
    const blue = computeFeatures(synth(128, 96, [20, 30, 50], [40, 110, 230], 0.4), 128, 96);
    expect(traitsFromFormula(red, meta(), 'aaaa').traits.element).toBe('fire');
    expect(traitsFromFormula(blue, meta(), 'aaaa').traits.element).toBe('water');
  });

  it('가운데 피사체가 있으면 집중도가 높다', () => {
    const subject = computeFeatures(synth(128, 128, [128, 128, 128], [250, 200, 40], 0.2), 128, 128);
    const flat = computeFeatures(synth(128, 128, [128, 128, 128], [128, 128, 128], 0.2), 128, 128);
    expect(subject.centerFocus).toBeGreaterThan(flat.centerFocus);
  });

  it('dHash는 같은 이미지면 같고 16자리 16진수', () => {
    const img = synth(64, 48, [10, 200, 10], [200, 10, 10]);
    const a = dHashFromGray(grayGrid9x8(img, 64, 48));
    const b = dHashFromGray(grayGrid9x8(img, 64, 48));
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });

  it('EXIF 메타정보가 키워드와 태그로 이어진다(GPS 좌표는 보존하지 않음)', () => {
    const exif = normalizeExif({
      Make: 'Apple', Model: 'iPhone 15', DateTimeOriginal: new Date(2024, 3, 10, 22, 0), ExposureTime: 1 / 1000,
      FocalLengthIn35mmFormat: 120, Flash: 'Flash fired', latitude: 37.5, longitude: 127, GPSAltitude: 1200,
    })!;
    expect(exif.hasGps).toBe(true);
    expect(JSON.stringify(exif)).not.toContain('37.5');
    const f = computeFeatures(synth(96, 96, [30, 30, 40], [90, 160, 60], 0.3), 96, 96);
    const { traits } = traitsFromFormula(f, meta({ exif }), 'beef');
    expect(traits.keywordHints).toEqual(expect.arrayContaining(['charge', 'ranged', 'barrier']));
    expect(traits.tags).toContain('여행');
    expect(traits.tags.length).toBeLessThanOrEqual(3);
  });

  it('공식 모드 카드는 예산을 지키고 결정론적이다', () => {
    const f = computeFeatures(synth(128, 96, [240, 230, 200], [120, 80, 40], 0.3), 128, 96);
    const a = traitsFromFormula(f, meta(), '0123456789abcdef');
    const b = traitsFromFormula(f, meta(), '0123456789abcdef');
    expect(a).toEqual(b);
    const card = designCard(a.traits);
    expect(checkBudget(card).problems).toEqual([]);
  });
});

describe('비전 응답', () => {
  const sample = {
    subject: '소파에서 자는 치즈 고양이', category: 'beast', category_confidence: 0.92, element: 'fire', mood: '평온', pose: '자는 중',
    presence: 0.35, aggression: 0.2, count: 1, keyword_hints: ['guard', 'nonsense'], tags: ['냥이', '소파', '집'],
    names: ['낮잠 수호자 냥이', '소파 위 치즈', '졸린 호랑이'], flavor: '깨우면 진짜 화낸다.', private_only: false, private_reasons: [], private_note: '',
  };

  it('코드 블록에 싸인 JSON도 읽고, 목록 밖 키워드는 버린다', () => {
    const r = parseVisionResult('```json\n' + JSON.stringify(sample) + '\n```');
    expect(r.keyword_hints).toEqual(['guard']);
    expect(r.category).toBe('beast');
  });

  it('잘못된 카테고리는 거부한다', () => {
    expect(() => parseVisionResult(JSON.stringify({ ...sample, category: 'dragon' }))).toThrow();
  });

  it('AI 결과를 합쳐도 수치는 엔진이 정하고 태그는 사전으로 정리된다', () => {
    const f = computeFeatures(synth(96, 96, [200, 120, 40], [230, 150, 60], 0.3), 96, 96);
    const base = traitsFromFormula(f, meta(), 'cafe').traits;
    const { traits } = traitsFromVision(base, parseVisionResult(JSON.stringify(sample)));
    expect(traits.tags[0]).toBe('고양이');
    expect(traits.tags).toContain('동물');
    const card = designCard({ ...traits, presence: 0.3 });
    expect(card.name).toBe('낮잠 수호자 냥이');
    expect(checkBudget(card).problems).toEqual([]);
  });
});

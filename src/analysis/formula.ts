// '공식 모드': AI 없이 픽셀 특성 + 파일/EXIF 메타정보를 공식으로 카드 특성(CardTraits)으로 바꿉니다.
// 모든 공식은 결정론적이라 같은 사진이면 언제나 같은 카드가 나옵니다. 화면의 '공식 안내'에도 같은 내용을 보여 줍니다.
import type { CardTraits } from '../engine/designer';
import { ELEMENT_LABEL } from '../engine/labels';
import { seedFrom } from '../engine/rng';
import type { Category, Element, Keyword } from '../engine/types';
import { exifRichness, isPhone, takenDate, type FileMeta } from './meta';
import type { PixelFeatures } from './pixels';

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface FormulaResult {
  traits: CardTraits;
  notes: string[];
}

/** 해시의 특정 비트 구간을 0..1 난수로(결정론적) */
function hashUnit(hash: string, offset: number): number {
  const h = seedFrom(hash + ':' + offset);
  return (h % 10000) / 10000;
}

/** 속성: 지배 색상과 밝기·채도 (+ 밤 사진 보정) */
export function elementFrom(f: PixelFeatures, meta: FileMeta | null): { element: Element; why: string } {
  const night = isNight(f, meta);
  if (f.saturation < 0.12 || f.dominantHueShare < 0.2) {
    if (f.brightness > 0.68) return { element: 'light', why: `채도 낮음(${pct(f.saturation)}) + 밝음(${pct(f.brightness)}) → 광휘` };
    if (f.brightness < 0.3 || night) return { element: 'shadow', why: `채도 낮음 + 어두움(${pct(f.brightness)}) → 그림자` };
    if (f.contrast > 0.18) return { element: 'steel', why: `회색조 + 대비 높음(${pct(f.contrast)}) → 강철` };
    return { element: 'neutral', why: `색 단서가 약함(채도 ${pct(f.saturation)}) → 무색` };
  }
  const h = f.dominantHue;
  let element: Element;
  if (h < 45 || h >= 330) element = 'fire';
  else if (h < 70) element = f.brightness > 0.45 ? 'light' : 'fire';
  else if (h < 165) element = 'forest';
  else if (h < 255) element = 'water';
  else element = 'shadow';
  if (night && element !== 'shadow' && f.brightness < 0.25) {
    return { element: 'shadow', why: `밤 사진 + 매우 어두움 → 그림자 (원래 ${ELEMENT_LABEL[element]})` };
  }
  if (f.saturation < 0.22 && f.contrast > 0.2 && (element === 'water' || element === 'forest')) {
    return { element: 'steel', why: `차가운 저채도 + 높은 대비 → 강철` };
  }
  return { element, why: `지배 색상 ${Math.round(h)}°(비중 ${pct(f.dominantHueShare)}) → ${ELEMENT_LABEL[element]}` };
}

export function isNight(f: PixelFeatures, meta: FileMeta | null): boolean {
  const e = meta?.exif;
  if (e?.dateTaken) {
    const hr = new Date(e.dateTaken).getHours();
    if (hr >= 20 || hr < 5) return true;
  }
  if (e?.iso && e.iso >= 1600) return true;
  if (e?.exposureTime && e.exposureTime >= 1 / 15) return f.brightness < 0.45;
  return f.brightness < 0.22;
}

/** 카테고리: 구도(가운데 집중도), 방향, 복잡도 */
export function categoryFrom(f: PixelFeatures, meta: FileMeta | null, hash: string): { category: Category; why: string } {
  const aspect = f.width / f.height;
  const tie = hashUnit(hash, 1);
  if (aspect > 1.3 && f.centerFocus < 0.35) {
    return { category: 'spell', why: `가로로 넓고 가운데 피사체가 약한(${pct(f.centerFocus)}) 풍경 → 마법` };
  }
  if (f.centerFocus < 0.3 && (f.colorfulness > 0.45 || f.entropy > 0.85 || aspect > 1.5)) {
    return { category: 'spell', why: `가운데 피사체가 약하고(${pct(f.centerFocus)}) 화면 전체가 다채로움 → 마법` };
  }
  if (f.centerFocus > 0.55 && f.entropy < 0.7 && f.edgeDensity < 0.35) {
    return { category: 'equipment', why: `단순한 배경 위 뚜렷한 물체(집중 ${pct(f.centerFocus)}, 복잡도 ${pct(f.entropy)}) → 아이템(장비)` };
  }
  if (aspect < 0.85 && f.centerFocus > 0.4 && (tie > 0.35 || isPhone(meta?.exif ?? null))) {
    return { category: 'character', why: `세로 구도 + 가운데 피사체(${pct(f.centerFocus)}) → 캐릭터` };
  }
  return { category: 'beast', why: `가운데 피사체가 있는 일반 사진 → 소환수` };
}

export function presenceFrom(f: PixelFeatures, meta: FileMeta | null): { presence: number; why: string } {
  const mp = (f.width * f.height) / 1e6;
  const srcMp = meta ? (meta.width * meta.height) / 1e6 : mp;
  const resNorm = clamp01(Math.log2(1 + srcMp) / Math.log2(1 + 48));
  const bpp = meta && meta.width * meta.height > 0 ? (meta.fileSize * 8) / (meta.width * meta.height) : 2;
  const detail = clamp01(bpp / 6);
  const presence = clamp01(0.45 * f.centerFocus + 0.25 * clamp01(f.contrast / 0.3) + 0.15 * resNorm + 0.15 * detail);
  return {
    presence,
    why: `존재감 = 0.45×집중(${pct(f.centerFocus)}) + 0.25×대비(${pct(clamp01(f.contrast / 0.3))}) + 0.15×해상도(${srcMp.toFixed(1)}MP→${pct(resNorm)}) + 0.15×디테일(${bpp.toFixed(1)}bpp→${pct(detail)}) = ${pct(presence)}`,
  };
}

export function aggressionFrom(f: PixelFeatures, meta: FileMeta | null): { aggression: number; why: string } {
  const warm01 = (f.warmth + 1) / 2;
  const fast = meta?.exif?.exposureTime ? clamp01(Math.log10(1 / meta.exif.exposureTime) / 3) : 0.4;
  const aggression = clamp01(0.4 * f.edgeDensity / 0.6 + 0.25 * f.saturation + 0.2 * warm01 + 0.15 * fast);
  return {
    aggression,
    why: `공격 성향 = 0.4×날카로움(${pct(f.edgeDensity)}) + 0.25×채도(${pct(f.saturation)}) + 0.2×따뜻함(${pct(warm01)}) + 0.15×셔터속도(${pct(fast)}) = ${pct(aggression)}`,
  };
}

export function uniquenessFrom(f: PixelFeatures, meta: FileMeta | null, hash: string): { uniqueness: number; why: string } {
  const rich = clamp01(exifRichness(meta?.exif ?? null));
  const luck = hashUnit(hash, 2);
  const u = clamp01(0.35 * f.entropy + 0.25 * f.colorfulness + 0.2 * rich + 0.2 * luck);
  return {
    uniqueness: u,
    why: `독특함 = 0.35×복잡도(${pct(f.entropy)}) + 0.25×다채로움(${pct(f.colorfulness)}) + 0.2×EXIF 풍부도(${pct(rich)}) + 0.2×해시 운(${pct(luck)}) = ${pct(u)}`,
  };
}

export function keywordHintsFrom(f: PixelFeatures, meta: FileMeta | null, element: Element): { hints: Keyword[]; why: string[] } {
  const e = meta?.exif;
  const hints: Keyword[] = [];
  const why: string[] = [];
  const add = (k: Keyword, reason: string) => {
    if (!hints.includes(k)) {
      hints.push(k);
      why.push(reason);
    }
  };
  const f35 = e?.focalLength35 ?? (e?.focalLength && e.focalLength > 10 ? e.focalLength : undefined);
  if (e?.exposureTime && e.exposureTime <= 1 / 500) add('charge', `빠른 셔터(1/${Math.round(1 / e.exposureTime)}s) → 돌격`);
  if (f35 && f35 >= 70) add('ranged', `망원 ${Math.round(f35)}mm → 원거리`);
  if (e?.flashFired) add('barrier', '플래시 사용 → 방벽');
  if (f.edgeDensity > 0.45 && f.warmth > 0.2) add('rush', `날카롭고 따뜻함 → 기습`);
  if (f.brightness < 0.3) add('stealth', `어두운 사진(${pct(f.brightness)}) → 위장`);
  if (element === 'forest' || (e?.dateTaken && [2, 3, 4].includes(new Date(e.dateTaken).getMonth()))) add('growth', '초록/봄 사진 → 성장');
  if (f.edgeDensity < 0.18 && f.centerFocus > 0.4) add('guard', '부드럽고 뚜렷한 피사체 → 수호');
  if (f.warmth > 0.4 && f.brightness < 0.4) add('lifesteal', '어둡고 붉은 톤 → 흡수');
  return { hints: hints.slice(0, 4), why };
}

const SEASONS = ['겨울', '겨울', '봄', '봄', '봄', '여름', '여름', '여름', '가을', '가을', '가을', '겨울'];

export function tagsFrom(f: PixelFeatures, meta: FileMeta | null, element: Element): { tags: string[]; why: string[] } {
  const tags: string[] = [];
  const why: string[] = [];
  const add = (t: string, reason: string) => {
    if (!tags.includes(t) && tags.length < 3) {
      tags.push(t);
      why.push(`[${t}] ${reason}`);
    }
  };
  const e = meta?.exif ?? null;
  if (e?.hasGps) add('여행', 'GPS 정보가 있음(좌표는 저장하지 않음)');
  if (isNight(f, meta)) add('밤', '촬영 시각/ISO/밝기');
  if (f.skyness > 0.45) add('하늘', `위쪽 1/3이 하늘색(${pct(f.skyness)})`);
  if (e?.altitude && e.altitude > 800) add('산', `고도 ${Math.round(e.altitude)}m`);
  if (element === 'forest') add('식물', '초록이 지배적');
  if (element === 'water') add('바다', '파랑이 지배적');
  if (element === 'steel') add('도시', '회색조·높은 대비');
  if (!e && /png|webp|gif|svg/.test(meta?.mimeType ?? '')) add('그림', 'EXIF 없는 PNG/WebP → 그림·스크린샷으로 추정');
  if (e?.dateTaken) add(SEASONS[new Date(e.dateTaken).getMonth()], '촬영한 달');
  if (isPhone(e)) add('폰카', `${e?.make} 기기`);
  else if (e?.make) add('카메라', `${e.make} 카메라`);
  if (tags.length < 1) add('추억', '기본 태그');
  return { tags, why };
}

const ADJ_COLOR: Record<Element, string[]> = {
  fire: ['붉은', '타오르는', '노을빛'],
  water: ['푸른', '물빛', '차가운'],
  forest: ['초록빛', '싱그러운', '이끼 낀'],
  light: ['금빛', '눈부신', '하얀'],
  shadow: ['보랏빛', '그림자 진', '한밤의'],
  steel: ['은빛', '강철의', '잿빛'],
  neutral: ['흑백의', '조용한', '빛바랜'],
};

const NOUNS: Record<Category, Record<Element, string[]>> = {
  character: {
    fire: ['요리사', '불꽃 검사', '축제꾼'], water: ['항해사', '서퍼', '우산 소녀'], forest: ['정원사', '숲지기', '등산가'],
    light: ['등대지기', '간호사', '사제'], shadow: ['마술사', '밤 산책자', '탐정'], steel: ['대장장이', '기관사', '정비공'], neutral: ['스케치 기사', '여행자', '관찰자'],
  },
  beast: {
    fire: ['불도마뱀', '여우', '화염 사자'], water: ['수달', '물고기 떼', '바다거북'], forest: ['사슴', '다람쥐', '숲 곰'],
    light: ['백조', '햇살 강아지', '병아리'], shadow: ['부엉이', '박쥐', '검은 고양이'], steel: ['골렘', '로봇', '기계 거미'], neutral: ['종이 새', '돌 거인', '눈사람'],
  },
  equipment: {
    fire: ['화덕 장갑', '불씨 랜턴', '석쇠 방패'], water: ['유리병', '물방울 부적', '조개 방패'], forest: ['나무 지팡이', '나뭇잎 망토', '도토리 목걸이'],
    light: ['햇살 브로치', '은방울', '빛 거울'], shadow: ['검은 망토', '달 열쇠', '그림자 단검'], steel: ['렌치', '강철 헬멧', '톱니 방패'], neutral: ['연필 검', '종이 갑옷', '낡은 열쇠'],
  },
  spell: {
    fire: ['불꽃놀이', '낙뢰', '열풍'], water: ['소나기', '밀물', '물보라'], forest: ['봄바람', '꽃비', '새싹 폭발'],
    light: ['첫 햇살', '축복', '빛의 장막'], shadow: ['정전', '밤의 장막', '그림자 손'], steel: ['정비', '철벽', '용접 불꽃'], neutral: ['기억 조각', '스케치', '되감기'],
  },
};

const TIME_ADJ = (hr: number) => (hr < 5 ? '새벽' : hr < 11 ? '아침' : hr < 16 ? '한낮' : hr < 19 ? '노을' : '한밤');

export function nameFrom(meta: FileMeta | null, category: Category, element: Element, hash: string, night: boolean): string {
  const r1 = seedFrom(hash + 'n1');
  const r2 = seedFrom(hash + 'n2');
  const noun = NOUNS[category][element][r1 % 3];
  const e = meta?.exif;
  let adj = ADJ_COLOR[element][r2 % 3];
  if (e?.dateTaken && r2 % 2 === 0) {
    const d = new Date(e.dateTaken);
    adj = r2 % 4 === 0 ? `${TIME_ADJ(d.getHours())}의` : `${SEASONS[d.getMonth()]}날의`;
  } else if (night && r2 % 3 === 0) adj = '한밤의';
  return `${adj} ${noun}`.slice(0, 20);
}

export function flavorFrom(meta: FileMeta | null, f: PixelFeatures): string {
  if (!meta) return '이름 모를 순간이 카드가 되었다.';
  const e = meta.exif;
  const d = takenDate(meta);
  const when = `${d.getFullYear()}년 ${SEASONS[d.getMonth()]}`;
  const device = e?.model ? (e.model.length > 18 ? e.model.slice(0, 18) : e.model) : null;
  if (device && e?.hasGps) return `${when}, ${device}로 어딘가 먼 곳에서 담은 장면.`;
  if (device) return `${when}, ${device}의 셔터가 붙잡은 순간.`;
  if (!e) return `${meta.width}×${meta.height} 픽셀 위에 그려진 이야기.`;
  return f.brightness < 0.3 ? `${when}, 어둠 속에서 건진 한 장.` : `${when}의 빛을 기억한다.`;
}

/** 공식 모드 전체 */
export function traitsFromFormula(f: PixelFeatures, meta: FileMeta | null, hash: string): FormulaResult {
  const el = elementFrom(f, meta);
  const cat = categoryFrom(f, meta, hash);
  const pres = presenceFrom(f, meta);
  const agg = aggressionFrom(f, meta);
  const uni = uniquenessFrom(f, meta, hash);
  const kw = keywordHintsFrom(f, meta, el.element);
  const tg = tagsFrom(f, meta, el.element);
  // 개체 수: 비중 12% 이상인 주요 색 덩어리 수(1~3)
  const count = Math.max(1, Math.min(3, f.palette.filter((p) => p.share > 0.12).length));
  const night = isNight(f, meta);
  const traits: CardTraits = {
    seed: seedFrom(hash),
    category: cat.category,
    element: el.element,
    presence: pres.presence,
    aggression: agg.aggression,
    uniqueness: uni.uniqueness,
    keywordHints: kw.hints,
    count,
    tags: tg.tags,
    name: nameFrom(meta, cat.category, el.element, hash, night),
    flavor: flavorFrom(meta, f),
  };
  // 주사위 성향: 아주 역동적인 이미지 중 일부(해시로 정해서 같은 사진은 항상 같음)
  if (agg.aggression >= 0.7 && traits.seed % 3 === 0) traits.dice = true;
  const notes = [
    `카테고리: ${cat.why}`,
    `속성: ${el.why}`,
    pres.why,
    agg.why,
    uni.why,
    ...kw.why.map((w) => `키워드 후보: ${w}`),
    ...tg.why.map((w) => `태그: ${w}`),
    `개체 수(토큰 소환 수): 주요 색 덩어리 ${count}개`,
  ];
  if (traits.dice) notes.push('주사위 성향: 공격 성향이 아주 높아(70% 이상) 피해 효과가 주사위 피해로 나와요');
  return { traits, notes };
}

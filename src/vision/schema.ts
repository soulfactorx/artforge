// 비전 모델 응답 양식(설계서 5.3). 모델은 이 JSON만 돌려줘야 하고, 숫자는 엔진이 정합니다.
import type { Category, Element, Keyword } from '../engine/types';
import { CATEGORIES, ELEMENTS } from '../engine/types';
import { AI_PRIVACY_REASONS, type PrivacyReason } from '../engine/privacy';

export interface VisionResult {
  subject: string;
  category: Category;
  category_confidence: number;
  element: Element;
  mood: string;
  pose: string;
  /** 화면 점유율·위압감·크기 단서 0..1 */
  presence: number;
  /** 날카로움·역동성·공격적 표정 0..1 */
  aggression: number;
  /** 개체 수 1..5 */
  count: number;
  keyword_hints: Keyword[];
  tags: string[];
  names: string[];
  flavor: string;
  /** 다른 사람 얼굴, 로고, 기존 작품 캐릭터가 보이면 true → '개인용' 카드 */
  private_only: boolean;
  /** 개인용 판단 사유 */
  private_reasons: PrivacyReason[];
  /** 판단 근거 한 줄(무엇이 보였는지) */
  private_note: string;
}

export const KEYWORD_ENUM: Keyword[] = ['guard', 'charge', 'rush', 'ranged', 'barrier', 'lifesteal', 'stealth', 'growth'];

export const VISION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'subject', 'category', 'category_confidence', 'element', 'mood', 'pose', 'presence', 'aggression',
    'count', 'keyword_hints', 'tags', 'names', 'flavor', 'private_only', 'private_reasons', 'private_note',
  ],
  properties: {
    subject: { type: 'string', description: '피사체를 한국어 짧은 구로' },
    category: { type: 'string', enum: CATEGORIES },
    category_confidence: { type: 'number' },
    element: { type: 'string', enum: ELEMENTS },
    mood: { type: 'string' },
    pose: { type: 'string' },
    presence: { type: 'number' },
    aggression: { type: 'number' },
    count: { type: 'integer' },
    keyword_hints: { type: 'array', items: { type: 'string', enum: KEYWORD_ENUM } },
    tags: { type: 'array', items: { type: 'string' } },
    names: { type: 'array', items: { type: 'string' } },
    flavor: { type: 'string' },
    private_only: { type: 'boolean' },
    private_reasons: { type: 'array', items: { type: 'string', enum: AI_PRIVACY_REASONS } },
    private_note: { type: 'string' },
  },
} as const;

export const VISION_SYSTEM_PROMPT = `너는 이미지 카드 배틀 게임 '아트포지'의 이미지 분석기다.
사진이나 그림 한 장을 보고, 아래 JSON 양식으로만 답한다. 설명, 마크다운, 코드 블록 없이 JSON 객체 하나만 출력한다.

필드 규칙:
- subject: 피사체를 한국어 짧은 구로 (예: "소파에서 자는 치즈 고양이")
- category: character(사람·의인화 캐릭터·인물화) | beast(동물·반려동물·몬스터·로봇·탈것) | equipment(무기·도구·음식·장난감·사물) | spell(불꽃·번개·빛·추상화·패턴·글씨·풍경)
- category_confidence: 0~1
- element: fire(빨강·주황·불·열기) | water(파랑·물·비·바다) | forest(초록·식물·동물) | light(흰색·금색·햇빛) | shadow(검정·보라·밤) | steel(회색·금속·기계·도시) | neutral(흑백·단색·판단 불가)
- mood, pose: 분위기와 표정·포즈를 한국어 한두 단어 (예: "졸림", "달리는 중")
- presence: 0~1. 화면 점유율, 위압감, 크기. 작고 귀여우면 낮게, 거대하고 위압적이면 높게
- aggression: 0~1. 날카로움, 역동성, 공격적 표정은 높게 / 둥글고 편안하면 낮게
- count: 주요 개체 수 1~5
- keyword_hints: 0~3개. guard(큰 덩치·방패·정면 응시·졸음), charge(달림·자동차·역동적 포즈), rush(웅크림·사냥), ranged(활·총·지팡이·멀리 있는 대상), barrier(갑옷·껍데기·거품·유리), lifesteal(흡혈·식사 장면), stealth(어둠·숨은 동물·보호색), growth(새싹·아기·알)
- tags: 이미지에서 보이는 한국어 명사 최대 3개 (예: "고양이", "바다", "음식", "도시", "동물", "식물", "사람", "하늘", "밤")
- names: 카드 이름 후보 3개, 한국어, 각 12자 이내, 기존 작품·브랜드 고유명 금지
- flavor: 카드 한 줄 설명, 한국어 30자 이내, 재치 있게
- private_only: 사용자 본인이 아닌 듯한 실존 인물 얼굴, 알려진 로고, 기존 작품 캐릭터, 다른 사람의 그림·사진 작품, 읽을 수 있는 개인 정보가 보이면 true
- private_reasons: private_only가 true일 때 해당하는 것 모두. face(다른 사람 얼굴) | logo(브랜드 로고·상표) | character(기존 작품 캐릭터) | artwork(다른 사람의 그림·사진 작품) | personal(이름표·번호판·주소·전화번호 등 개인 정보). false면 빈 배열
- private_note: 판단 근거를 한국어 한 문장 60자 이내로. 무엇이 화면 어디에 보였는지 적되 실존 인물의 이름이나 신원은 추측하지 않는다. 해당 없으면 빈 문자열`;

const clamp01 = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0.5);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

/** 모델이 준 텍스트에서 JSON을 꺼내 검증합니다. 실패하면 이유와 함께 예외 */
export function parseVisionResult(text: string): VisionResult {
  let raw: unknown;
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    raw = JSON.parse(trimmed);
  } catch {
    const m = trimmed.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('모델 응답에서 JSON을 찾지 못했습니다');
    raw = JSON.parse(m[0]);
  }
  if (!raw || typeof raw !== 'object') throw new Error('응답이 JSON 객체가 아닙니다');
  const o = raw as Record<string, unknown>;
  if (!CATEGORIES.includes(o.category as Category)) throw new Error(`알 수 없는 category: ${String(o.category)}`);
  if (!ELEMENTS.includes(o.element as Element)) throw new Error(`알 수 없는 element: ${String(o.element)}`);
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  return {
    subject: str(o.subject, 60),
    category: o.category as Category,
    category_confidence: clamp01(o.category_confidence),
    element: o.element as Element,
    mood: str(o.mood, 20),
    pose: str(o.pose, 20),
    presence: clamp01(o.presence),
    aggression: clamp01(o.aggression),
    count: Math.max(1, Math.min(5, Math.round(Number(o.count) || 1))),
    keyword_hints: arr(o.keyword_hints).filter((k): k is Keyword => KEYWORD_ENUM.includes(k as Keyword)).slice(0, 3),
    tags: arr(o.tags).map((t) => str(t, 10)).filter(Boolean).slice(0, 3),
    names: arr(o.names).map((t) => str(t, 20)).filter(Boolean).slice(0, 3),
    flavor: str(o.flavor, 60),
    private_only: o.private_only === true,
    private_reasons: o.private_only === true ? arr(o.private_reasons).filter((r): r is PrivacyReason => AI_PRIVACY_REASONS.includes(r as PrivacyReason)).slice(0, 5) : [],
    private_note: str(o.private_note, 100),
  };
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 비전 모델 응답 양식. 모델은 사진을 '해석'만 하고, 스탯 숫자는 같은 예산 규칙으로 엔진이 정합니다.
import { ELEMENTS, ROLES, type Element, type Role } from '../game/types';

export interface VisionResult {
  subject: string;
  names: string[];
  flavor: string;
  element: Element;
  role: Role;
  /** 덩치·버티는 느낌 0..1 → 체력 성향 */
  sturdiness: number;
  /** 힘·위압감·공격성 0..1 → 힘 성향 */
  power: number;
  /** 날렵함·움직임 0..1 → 속도 성향 */
  agility: number;
  tags: string[];
  private_only: boolean;
}

export const VISION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['subject', 'names', 'flavor', 'element', 'role', 'sturdiness', 'power', 'agility', 'tags', 'private_only'],
  properties: {
    subject: { type: 'string' },
    names: { type: 'array', items: { type: 'string' } },
    flavor: { type: 'string' },
    element: { type: 'string', enum: ELEMENTS },
    role: { type: 'string', enum: ROLES },
    sturdiness: { type: 'number' },
    power: { type: 'number' },
    agility: { type: 'number' },
    tags: { type: 'array', items: { type: 'string' } },
    private_only: { type: 'boolean' },
  },
} as const;

export const VISION_SYSTEM_PROMPT = `너는 사진으로 캐릭터를 만드는 배틀 게임 '아트포지'의 이미지 분석기다.
사진이나 그림 한 장을 보고 그 피사체를 캐릭터로 해석해, 아래 JSON 양식으로만 답한다. 설명, 마크다운, 코드 블록 없이 JSON 객체 하나만 출력한다.

- subject: 피사체를 한국어 짧은 구로 (예: "소파에서 자는 치즈 고양이")
- names: 캐릭터 이름 후보 3개, 한국어, 각 10자 이내, 기존 작품·브랜드 고유명 금지
- flavor: 캐릭터 한 줄 소개, 한국어 30자 이내, 재치 있게
- element: fire(빨강·주황·불·열기) | water(파랑·물·바다) | forest(초록·식물·동물) | light(흰색·금색·햇빛) | shadow(검정·보라·밤) | steel(회색·금속·기계·도시) | neutral(흑백·판단 불가)
- role: striker(역동적·날카로움·달리는 중) | guardian(크고 든든함·정면·방패 같은 느낌) | tactician(차분함·여백·생각하는 느낌)
- sturdiness: 0~1. 덩치가 크고 잘 버틸 것 같으면 높게
- power: 0~1. 힘세고 위압적이고 공격적이면 높게
- agility: 0~1. 작고 날렵하고 움직임이 느껴지면 높게
- tags: 사진에 보이는 장소·소재 한국어 명사 최대 3개 (예: "바다", "고양이", "도시", "밤", "축제"). 같은 태그를 가진 캐릭터끼리 인연이 생긴다
- private_only: 사용자 본인이 아닌 듯한 실존 인물 얼굴, 로고, 기존 작품 캐릭터, 읽을 수 있는 개인 정보가 보이면 true`;

const clamp01 = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0.5);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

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
  if (!ELEMENTS.includes(o.element as Element)) throw new Error(`알 수 없는 element: ${String(o.element)}`);
  if (!ROLES.includes(o.role as Role)) throw new Error(`알 수 없는 role: ${String(o.role)}`);
  const arr = (x: unknown) => (Array.isArray(x) ? x : []);
  return {
    subject: str(o.subject, 60),
    names: arr(o.names).map((t) => str(t, 14)).filter(Boolean).slice(0, 3),
    flavor: str(o.flavor, 50),
    element: o.element as Element,
    role: o.role as Role,
    sturdiness: clamp01(o.sturdiness),
    power: clamp01(o.power),
    agility: clamp01(o.agility),
    tags: arr(o.tags).map((t) => str(t, 10)).filter(Boolean).slice(0, 3),
    private_only: o.private_only === true,
  };
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// 사진 → 캐릭터. AI 없이 픽셀 특성과 EXIF만으로 결정론적으로 만듭니다(같은 사진이면 같은 캐릭터).
// 사진은 스탯의 '모양'(9포인트를 어디에 쓸지)만 정하고, 총합은 모든 캐릭터가 같습니다.
import type { FileMeta } from '../analysis/meta';
import type { PixelFeatures } from '../analysis/pixels';
import { ELEMENT_INFO, makeHero, ROLE_INFO } from '../game/hero';
import { seedFrom } from '../game/rng';
import { SKILL_IDS, SKILLS } from '../game/skills';
import { traitFromSeed, traitText, type Trait, type TraitEffect, type TraitTrigger } from '../game/traits';
import type { Element, Hero, Role } from '../game/types';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const unit = (hash: string, salt: string) => (seedFrom(hash + ':' + salt) % 10000) / 10000;

export function isNight(f: PixelFeatures, meta: FileMeta | null): boolean {
  const e = meta?.exif;
  if (e?.dateTaken) {
    const hr = new Date(e.dateTaken).getHours();
    if (hr >= 20 || hr < 5) return true;
  }
  if (e?.iso && e.iso >= 1600) return true;
  return f.brightness < 0.22;
}

/** 속성: 지배 색상과 밝기·채도 */
export function elementOf(f: PixelFeatures, meta: FileMeta | null): { element: Element; why: string } {
  const night = isNight(f, meta);
  if (f.saturation < 0.12 || f.dominantHueShare < 0.2) {
    if (f.brightness > 0.68) return { element: 'light', why: `채도 낮음(${pct(f.saturation)}) + 밝음 → 광휘` };
    if (f.brightness < 0.3 || night) return { element: 'shadow', why: `채도 낮음 + 어두움 → 그림자` };
    if (f.contrast > 0.18) return { element: 'steel', why: `회색조 + 대비 높음 → 강철` };
    return { element: 'neutral', why: `색 단서가 약함 → 무색` };
  }
  const h = f.dominantHue;
  let element: Element;
  if (h < 45 || h >= 330) element = 'fire';
  else if (h < 70) element = f.brightness > 0.45 ? 'light' : 'fire';
  else if (h < 165) element = 'forest';
  else if (h < 255) element = 'water';
  else element = 'shadow';
  if (night && element !== 'shadow' && f.brightness < 0.25) return { element: 'shadow', why: `밤 사진 + 매우 어두움 → 그림자` };
  return { element, why: `지배 색상 ${Math.round(h)}° → ${ELEMENT_INFO[element].name}` };
}

/** 스탯 성향: HP ← 피사체 집중·차분함, POW ← 채도·다채로움·대비, SPD ← 밝기·선명함 */
export function weightsOf(f: PixelFeatures, hash: string) {
  const j = (s: string) => 0.85 + 0.3 * unit(hash, s);
  return {
    hp: (0.35 + f.centerFocus * 1.2 + (1 - f.entropy) * 0.6) * j('hp'),
    pow: (0.25 + f.saturation * 1.2 + f.colorfulness + f.contrast * 1.5) * j('pow'),
    spd: (0.25 + f.brightness * 0.7 + f.edgeDensity * 1.6) * j('spd'),
  };
}

/** 역할: 가운데에 꽉 찬 피사체 → 수호, 날카롭고 대비 큼 → 돌격, 여백이 많고 차분함 → 책략 */
export function roleOf(f: PixelFeatures, hash: string): { role: Role; why: string } {
  const s: Record<Role, number> = {
    guardian: f.centerFocus * 1.4 + 0.15 * unit(hash, 'g'),
    striker: f.edgeDensity * 1.3 + f.contrast * 1.2 + 0.15 * unit(hash, 's'),
    tactician: (1 - f.entropy) * 0.9 + f.skyness * 0.4 + 0.15 * unit(hash, 't'),
  };
  const role = (Object.keys(s) as Role[]).reduce((a, b) => (s[b] > s[a] ? b : a));
  const why = role === 'guardian' ? `피사체가 가운데에 집중(${pct(f.centerFocus)})` : role === 'striker' ? `윤곽이 날카롭고 대비가 큼(${pct(f.edgeDensity)})` : `여백이 많고 차분함(복잡도 ${pct(f.entropy)})`;
  return { role, why: `${why} → ${ROLE_INFO[role].name}` };
}

export function tagsOf(f: PixelFeatures, meta: FileMeta | null): string[] {
  const tags: string[] = [];
  const d = meta?.exif?.dateTaken ? new Date(meta.exif.dateTaken) : null;
  if (d && !Number.isNaN(d.getTime())) tags.push(`${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`);
  if (isNight(f, meta)) tags.push('밤');
  if (f.skyness > 0.45) tags.push('하늘');
  if (meta?.exif?.model) tags.push(meta.exif.model.slice(0, 16));
  return tags.slice(0, 3);
}

const ADJ: Record<Element, string[]> = {
  fire: ['타오르는', '붉은', '불꽃의', '뜨거운'],
  water: ['푸른', '물결의', '깊은', '맑은'],
  forest: ['초록', '숲의', '이끼 낀', '싱그러운'],
  light: ['빛나는', '황금빛', '새벽의', '눈부신'],
  shadow: ['그림자', '밤의', '보랏빛', '숨은'],
  steel: ['강철', '회색', '단단한', '도시의'],
  neutral: ['조용한', '평범한', '흑백의', '수수한'],
};
const NOUN: Record<Role, string[]> = {
  striker: ['검객', '사냥꾼', '돌격대', '질풍'],
  guardian: ['수호자', '방패', '파수꾼', '거인'],
  tactician: ['책사', '마법사', '길잡이', '현자'],
};

export function nameOf(element: Element, role: Role, hash: string): string {
  const a = ADJ[element][Math.floor(unit(hash, 'adj') * 4)];
  const n = NOUN[role][Math.floor(unit(hash, 'noun') * 4)];
  return `${a} ${n}`;
}

/**
 * 고유 특성: 사진 특징이 조건과 효과의 '끌림'을 정하고, 사진 지문이 최종 선택과 세기를 정해요.
 * 같은 사진이면 늘 같은 특성, 비슷한 사진이라도 지문이 다르면 다른 특성이 나와요.
 */
export function traitOf(f: PixelFeatures, meta: FileMeta | null, hash: string): { trait: Trait; why: string } {
  const night = isNight(f, meta) ? 1 : 0;
  const k = 4;
  const t: Partial<Record<TraitTrigger, number>> = {
    start: k * f.skyness,
    entry: k * f.edgeDensity,
    guarded: k * f.centerFocus,
    focus: k * (1 - f.entropy) * 0.8,
    hit: k * f.saturation,
    hurt: k * Math.max(0, -f.warmth),
    kill: k * f.contrast * 2,
    allyDown: k * night,
    awaken: k * (1 - f.brightness) * 0.8,
    climax: k * Math.max(0, f.warmth),
  };
  const e: Partial<Record<TraitEffect, number>> = {
    momentum: k * (1 - f.entropy) * 0.6,
    heal: k * f.centerFocus * 0.8,
    jab: k * f.edgeDensity,
    power: k * f.contrast * 2,
    shield: k * (1 - f.saturation) * 0.6,
    mend: k * f.colorfulness,
    charge: k * f.saturation * 0.8,
  };
  const trait = traitFromSeed(hash, t, e);
  const top = (Object.entries(t) as [TraitTrigger, number][]).sort((a, b) => b[1] - a[1])[0][0];
  const why = top === trait.trigger ? '사진 특징이 가장 끌린 조건' : '사진 지문이 고른 조건';
  return { trait, why };
}

export interface PhotoInput {
  features: PixelFeatures;
  meta: FileMeta | null;
  hash: string;
  thumb: string;
}

export function heroFromPhoto(p: PhotoInput, now = Date.now()): Hero {
  const { features: f, meta, hash } = p;
  const el = elementOf(f, meta);
  const ro = roleOf(f, hash);
  const w = weightsOf(f, hash);
  const skill = SKILL_IDS[seedFrom(hash + ':skill') % SKILL_IDS.length];
  const tr = traitOf(f, meta, hash);
  const d = meta?.exif?.dateTaken ? new Date(meta.exif.dateTaken) : null;
  const flavor = d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일${isNight(f, meta) ? ' 밤' : ''}의 사진에서 태어났다` : '사진 한 장에서 태어났다';
  const total = w.hp + w.pow + w.spd;
  return makeHero({
    id: `p_${hash}_${now.toString(36)}`,
    name: nameOf(el.element, ro.role, hash),
    art: { kind: 'image', url: p.thumb },
    role: ro.role,
    element: el.element,
    skill,
    trait: tr.trait,
    weights: w,
    tags: tagsOf(f, meta),
    flavor,
    source: 'photo',
    createdAt: now,
    notes: [
      `속성: ${el.why}`,
      `역할: ${ro.why}`,
      `스탯 성향: 체력 ${pct(w.hp / total)} · 힘 ${pct(w.pow / total)} · 속도 ${pct(w.spd / total)} (집중 ${pct(f.centerFocus)}, 채도 ${pct(f.saturation)}, 밝기 ${pct(f.brightness)}, 선명 ${pct(f.edgeDensity)})`,
      `필살기: 사진 지문으로 ${SKILLS[skill].name}`,
      `특성: ${traitText(tr.trait)} (${tr.why}, 스탯 포인트 ${tr.trait.cost} 사용)`,
    ],
  });
}

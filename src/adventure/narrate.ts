// SPDX-License-Identifier: AGPL-3.0-or-later
// 사건 글 다시 쓰기: 등록한 AI 모델이 있으면 내 카드 태그로 사건 글을 새로 씁니다.
// 선택지와 판정은 그대로이고 글만 바뀝니다. 실패하거나 모델이 없으면 템플릿 글을 그대로 씁니다.
import { chatJson, type VisionModelConfig } from '../vision/providers';
import type { EventDef } from './data';

const SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, text: { type: 'string' } },
  required: ['title', 'text'],
  additionalProperties: false,
};

/** 모델 응답 검증: 짧은 한국어 글만 받습니다 */
export function parseNarration(raw: string): { title: string; text: string } | null {
  try {
    const j = JSON.parse(raw) as { title?: unknown; text?: unknown };
    if (typeof j.title !== 'string' || typeof j.text !== 'string') return null;
    const clean = (t: string, max: number) => t.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
    const title = clean(j.title, 24);
    const text = clean(j.text, 220);
    if (!title || text.length < 8) return null;
    return { title, text };
  } catch {
    return null;
  }
}

export async function narrateEvent(
  cfg: VisionModelConfig,
  def: EventDef,
  filled: { title: string; text: string },
  ctx: { tag: string; tags: string[]; leader: string },
  signal?: AbortSignal,
): Promise<{ title: string; text: string } | null> {
  const choices = def.choices.map((c) => `- ${c.label}`).join('\n');
  const raw = await chatJson(
    cfg,
    {
      system:
        '너는 카드 게임 모험 모드의 사건 글을 쓰는 작가다. 주어진 사건의 상황과 선택지 뜻은 바꾸지 말고, 플레이어 카드의 태그를 소재로 분위기를 살려 짧게 다시 써라. 한국어 존댓말 없이 서술체 2~3문장, 200자 이내. 제목은 12자 이내. 선택지 결과를 미리 말하지 마라.',
      user: `사건 제목: ${filled.title}\n원래 글: ${filled.text}\n선택지:\n${choices}\n리더 이름: ${ctx.leader}\n핵심 태그: ${ctx.tag}\n그 밖의 태그: ${ctx.tags.slice(0, 8).join(', ')}`,
      schema: SCHEMA,
      maxTokens: 400,
    },
    signal,
    'adventure',
  );
  return parseNarration(raw);
}

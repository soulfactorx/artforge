// SPDX-License-Identifier: AGPL-3.0-or-later
// 저장된 사진 캐릭터를 AI로 다시 해석하기, 여러 장을 차례로 처리하기
import { loadImageFile } from '../analysis/load';
import type { Hero } from '../game/types';
import type { VisionModelConfig } from '../vision/providers';
import { analyzeWithVision } from '../vision/providers';
import { heroFromVision } from './fromVision';

/** 카드 그림(저장된 JPEG)으로 다시 분석. id·그림·특성·만든 날은 그대로 둬요 */
export async function reinterpretHero(hero: Hero, model: VisionModelConfig, signal?: AbortSignal): Promise<Hero> {
  if (hero.art.kind !== 'image') throw new Error('사진으로 만든 캐릭터만 AI로 해석할 수 있어요');
  const blob = await (await fetch(hero.art.url)).blob();
  const file = new File([blob], `${hero.id}.jpg`, { type: blob.type || 'image/jpeg' });
  const img = await loadImageFile(file);
  URL.revokeObjectURL(img.sourceUrl);
  const v = await analyzeWithVision(model, img.visionImage, signal);
  const next = heroFromVision(hero, img.features, img.hash, v, model.label);
  return { ...next, id: hero.id, art: hero.art, createdAt: hero.createdAt };
}

/** 여러 작업을 동시에 n개씩. 멈추면 남은 일은 건너뜀 */
export async function runBatch<T>(items: T[], worker: (item: T) => Promise<void>, opts: { concurrency?: number; onProgress?: (done: number, total: number) => void; stopped?: () => boolean } = {}) {
  let next = 0;
  let done = 0;
  const n = Math.max(1, Math.min(opts.concurrency ?? 2, items.length));
  const lane = async () => {
    while (next < items.length && !opts.stopped?.()) {
      const item = items[next++];
      await worker(item);
      done++;
      opts.onProgress?.(done, items.length);
    }
  };
  await Promise.all(Array.from({ length: n }, lane));
}

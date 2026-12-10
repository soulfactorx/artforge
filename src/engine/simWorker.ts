// SPDX-License-Identifier: AGPL-3.0-or-later
// 룰 시뮬레이션 작업자: 화면이 멈추지 않게 따로 돌립니다.
import { SAMPLE_CARDS, SAMPLE_LEADERS } from '../data/samples';
import { emptyTotals, report, simulateOne } from './sim';
import type { Rules } from './types';

self.onmessage = (ev: MessageEvent<{ rules: Rules; games: number; seed: number }>) => {
  const { rules, games, seed } = ev.data;
  const t = emptyTotals();
  for (let i = 0; i < games; i++) {
    simulateOne(rules, SAMPLE_CARDS, SAMPLE_LEADERS, seed + i, t);
    (self as unknown as Worker).postMessage({ done: i + 1, report: report(t) });
  }
};

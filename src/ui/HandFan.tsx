// SPDX-License-Identifier: AGPL-3.0-or-later
// 손패: 장수가 많아도 화면 폭 안에 겹쳐서 모두 보여 줍니다.
// 누르고 손가락(마우스)을 옆으로 훑으면 손가락 아래 카드가 떠오르고 크게 미리 보입니다.
// 손을 떼면: 거의 움직이지 않았으면 그 카드를 누른 것(onTap), 훑었으면 미리보기만 닫습니다.
import { useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import type { Term } from '../engine/terms';
import type { Card } from '../engine/types';
import { CardView } from './CardView';

export interface HandItem {
  key: string;
  card: Card;
  dim?: boolean;
  glow?: boolean;
  hinted?: boolean;
  selected?: boolean;
  badges?: string[];
}

export function HandFan({
  items,
  size,
  scale,
  onTap,
  onPeek,
  extraTerms,
  className = '',
}: {
  items: HandItem[];
  size: 'sm' | 'md';
  scale?: number;
  onTap: (key: string) => void;
  onPeek: (card: Card) => void;
  extraTerms?: Term[];
  className?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const down = useRef<{ x: number; y: number; id: number; moved: boolean; key: string | null; t: number } | null>(null);
  const hold = useRef<number>(0);

  const keyAt = (x: number, y: number): string | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-hk]');
    return el?.dataset.hk ?? null;
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const k = keyAt(e.clientX, e.clientY);
    down.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, key: k, t: Date.now() };
    setActive(k);
    // 터치: 잠깐 누르고 있으면 미리보기(옮기지 않아도)
    window.clearTimeout(hold.current);
    if (e.pointerType !== 'mouse') hold.current = window.setTimeout(() => setPreview(true), 260);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = down.current;
    if (!d) {
      // 마우스를 올려 두면 카드를 띄우고, 잠시 머물면 크게 보여 줍니다
      if (e.pointerType === 'mouse') {
        const k = keyAt(e.clientX, e.clientY);
        if (k !== active) {
          setActive(k);
          setPreview(false);
          window.clearTimeout(hold.current);
          if (k) hold.current = window.setTimeout(() => setPreview(true), 450);
        }
      }
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
      d.moved = true;
      setPreview(true);
    }
    const k = keyAt(e.clientX, e.clientY);
    if (k) setActive(k);
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = down.current;
    down.current = null;
    window.clearTimeout(hold.current);
    const wasPreview = preview;
    setPreview(false);
    if (e.pointerType !== 'mouse') setActive(null);
    if (!d) return;
    const held = e.pointerType !== 'mouse' && Date.now() - d.t > 260;
    if (!d.moved && !held && d.key) onTap(d.key);
    // 길게 누르거나 훑은 뒤 떼면 미리보기만 보고 끝(누름으로 치지 않음)
    void wasPreview;
  };
  const onLeave = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !down.current) {
      window.clearTimeout(hold.current);
      setActive(null);
      setPreview(false);
    }
  };

  const cur = items.find((i) => i.key === active);
  return (
    <div
      className={`hand-fan ${className}`}
      style={{ '--n': Math.max(1, items.length) } as CSSProperties}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={onLeave}
    >
      <span className="hand-count" title="손패 장수">✋ {items.length}</span>
      {items.length === 0 && <span className="muted small hand-empty">손패 없음</span>}
      {items.map((h, i) => (
        <div
          key={h.key}
          data-hk={h.key}
          className={`hand-slot ${active === h.key ? 'lift' : ''}`}
          style={{ zIndex: active === h.key ? 50 : i + 1 }}
          onContextMenu={(e) => {
            e.preventDefault();
            onPeek(h.card);
          }}
        >
          <CardView card={h.card} size={size} scale={scale} dim={h.dim} glow={h.glow} hinted={h.hinted} selected={h.selected} badges={h.badges} />
        </div>
      ))}
      {preview && cur && (
        <div className="hand-preview" aria-hidden>
          <CardView card={cur.card} size="lg" scale={scale} extraTerms={extraTerms} />
        </div>
      )}
    </div>
  );
}

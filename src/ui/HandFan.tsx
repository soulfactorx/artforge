// SPDX-License-Identifier: AGPL-3.0-or-later
// 손패: 장수가 많아도 화면 폭 안에 겹쳐서 모두 보여 줍니다.
// 누르고 손가락(마우스)을 옆으로 훑으면 손가락 아래 카드가 떠오르고 크게 미리 보입니다.
// 손을 떼면: 거의 움직이지 않았으면 그 카드를 누른 것(onTap), 훑었으면 미리보기만 닫습니다.
// 카드를 손패 위쪽(전장)으로 끌어 올리면 '끌어 내기'로 바뀌고, 놓은 자리에 냅니다(onDrop).
import { useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { useBack } from './back';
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
  onDragStart,
  onDrop,
  extraTerms,
  className = '',
}: {
  items: HandItem[];
  size: 'sm' | 'md';
  scale?: number;
  onTap: (key: string) => void;
  onPeek: (card: Card) => void;
  /** 끌어 내기를 시작해도 되면 true */
  onDragStart?: (key: string) => boolean;
  /** 끌어 낸 카드를 화면 (x, y)에 놓음 */
  onDrop?: (key: string, x: number, y: number) => void;
  extraTerms?: Term[];
  className?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const down = useRef<{ x: number; y: number; id: number; moved: boolean; key: string | null; t: number; tried?: boolean } | null>(null);
  const hold = useRef<number>(0);
  const lastPointer = useRef<string>('mouse');
  const [drag, setDrag] = useState<{ key: string; x: number; y: number } | null>(null);
  const fanRef = useRef<HTMLDivElement>(null);
  // 스마트폰 뒤로 가기: 끌던 카드·크게 보기를 내려놓습니다
  useBack(!!drag || preview, () => {
    down.current = null;
    window.clearTimeout(hold.current);
    setDrag(null);
    setPreview(false);
    setActive(null);
  });

  const keyAt = (x: number, y: number): string | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-hk]');
    return el?.dataset.hk ?? null;
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    lastPointer.current = e.pointerType;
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
    if (drag) {
      setDrag({ ...drag, x: e.clientX, y: e.clientY });
      return;
    }
    // 처음 움직임이 위쪽이면 그 카드를 끌어 내기(옆으로 훑기 중이었다면 손패 위로 벗어날 때)
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const top = fanRef.current?.getBoundingClientRect().top ?? 0;
    const upFirst = !d.moved && dy < -14 && -dy > Math.abs(dx);
    const leftFan = d.moved && e.clientY < top - 16;
    if (d.key && onDrop && !d.tried && (upFirst || leftFan)) {
      d.tried = true;
      window.clearTimeout(hold.current);
      if (onDragStart?.(d.key) ?? true) {
        d.moved = true;
        setPreview(false);
        setActive(d.key);
        setDrag({ key: d.key, x: e.clientX, y: e.clientY });
        return;
      }
    }
    // 위로 올리는 중이면 훑기로 바꾸지 않고 끌어 내기를 기다립니다
    if (!d.moved && dy < 0 && -dy >= Math.abs(dx)) return;
    if (!d.moved && Math.hypot(dx, dy) > 8) {
      d.moved = true;
      setPreview(true);
    }
    const k = keyAt(e.clientX, e.clientY);
    if (k) {
      setActive(k);
      d.key = k;
    }
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = down.current;
    down.current = null;
    window.clearTimeout(hold.current);
    const wasPreview = preview;
    setPreview(false);
    if (drag) {
      setDrag(null);
      setActive(null);
      if (e.type === 'pointerup') onDrop?.(drag.key, e.clientX, e.clientY);
      return;
    }
    if (e.pointerType !== 'mouse') setActive(null);
    if (!d) return;
    const held = e.pointerType !== 'mouse' && Date.now() - d.t > 260;
    if (!d.moved && !held && d.key && e.type === 'pointerup') onTap(d.key);
    // 길게 누르거나 훑은 뒤 떼면 미리보기만 보고 끝(누름으로 치지 않음)
    void wasPreview;
  };
  const onLeave = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && !down.current && !drag) {
      window.clearTimeout(hold.current);
      setActive(null);
      setPreview(false);
    }
  };

  const cur = items.find((i) => i.key === active);
  return (
    <div
      ref={fanRef}
      className={`hand-fan ${className} ${drag ? 'dragging' : ''}`}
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
          className={`hand-slot ${active === h.key ? 'lift' : ''} ${drag?.key === h.key ? 'drag-src' : ''}`}
          style={{ zIndex: active === h.key ? 50 : i + 1 }}
          onContextMenu={(e) => {
            // 터치에서 길게 누르면 이미 미리보기가 뜨므로 상세 창은 마우스 오른쪽 클릭에서만 엽니다
            e.preventDefault();
            if (lastPointer.current === 'mouse') onPeek(h.card);
          }}
        >
          <CardView card={h.card} size={size} scale={scale} dim={h.dim} glow={h.glow} hinted={h.hinted} selected={h.selected} badges={h.badges} />
        </div>
      ))}
      {drag && (() => {
        const dc = items.find((i) => i.key === drag.key);
        return dc ? (
          <div className="hand-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden>
            <CardView card={dc.card} size={size} scale={scale} />
          </div>
        ) : null;
      })()}
      {preview && !drag && cur && (
        <div className="hand-preview" aria-hidden>
          <CardView card={cur.card} size="lg" scale={scale} extraTerms={extraTerms} />
        </div>
      )}
    </div>
  );
}

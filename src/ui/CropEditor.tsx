// 카드 그림 자르기: 드래그로 이동, 슬라이더·휠·두 손가락으로 확대/축소. 카드 전체 비율(2:3) 고정.
import { useEffect, useRef, useState } from 'react';
import { ART_ASPECT, cropRect, DEFAULT_CROP, minZoom, renderCrop, type Crop } from '../analysis/load';

interface Props {
  src: string;
  width: number;
  height: number;
  value: Crop;
  onChange: (crop: Crop, thumb: string) => void;
}

const MAX_ZOOM = 5;

export function CropEditor({ src, width, height, value, onChange }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [crop, setCropState] = useState<Crop>(value);
  // 이벤트 핸들러가 항상 최신 값을 보도록 ref에도 둡니다(빠른 드래그에서 마지막 위치를 놓치지 않게)
  const latest = useRef<Crop>(value);
  const setCrop = (next: Crop | ((c: Crop) => Crop)) => {
    const v = typeof next === 'function' ? next(latest.current) : next;
    latest.current = v;
    setCropState(v);
  };
  const [frameW, setFrameW] = useState(360);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ crop: Crop; dist?: number; x: number; y: number } | null>(null);
  const zMin = minZoom(width, height);

  useEffect(() => setCrop(value), [src]); // 다른 이미지로 바뀌면 초기화

  useEffect(() => {
    const img = new Image();
    img.src = src;
    imgRef.current = img;
  }, [src]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commit = (c: Crop) => {
    const img = imgRef.current;
    if (!img) return;
    const done = () => {
      const r = cropRect(width, height, c);
      const fixed = { ...c, cx: r.cx, cy: r.cy };
      onChange(fixed, renderCrop(img, width, height, fixed));
    };
    if (img.complete) done();
    else img.onload = done;
  };

  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(zMin, z));

  // 화면 표시: 보이는 사각형 r이 프레임을 꽉 채우도록 이미지를 배치
  const r = cropRect(width, height, crop);
  const k = frameW / r.w; // 원본 px → 화면 px
  const frameH = frameW / ART_ASPECT;

  const pan = (c: Crop, dx: number, dy: number): Crop => {
    const rr = cropRect(width, height, c);
    const scale = frameW / rr.w;
    return { ...c, cx: rr.cx - dx / scale / width, cy: rr.cy - dy / scale / height };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    gesture.current = {
      crop: latest.current,
      x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
      y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
      dist: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : undefined,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const g = gesture.current;
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let next = pan(g.crop, mx - g.x, my - g.y);
    if (pts.length === 2 && g.dist) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      next = { ...next, zoom: clampZoom(g.crop.zoom * (d / g.dist)) };
    }
    setCrop(next);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      gesture.current = null;
      commit(latest.current);
    } else {
      // 손가락 하나를 떼면 남은 손가락 기준으로 다시 시작
      const pts = [...pointers.current.values()];
      gesture.current = { crop: latest.current, x: pts[0].x, y: pts[0].y };
    }
  };

  const wheelTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = latest.current;
      const next = { ...c, zoom: clampZoom(c.zoom * Math.exp(-e.deltaY * 0.0015)) };
      setCrop(next);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => commit(latest.current), 200);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const setAndCommit = (c: Crop) => {
    setCrop(c);
    commit(c);
  };

  return (
    <div className="crop">
      <div
        ref={frameRef}
        className="crop-frame"
        style={{ height: frameH }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          style={{ width: width * k, height: height * k, transform: `translate(${-r.x * k}px, ${-r.y * k}px)` }}
        />
        <div className="crop-grid" />
        <div className="crop-safe"><span>이름·능력 글자가 겹치는 곳</span></div>
      </div>
      <div className="row crop-tools">
        <span>🔍</span>
        <input
          type="range"
          min={Math.round(zMin * 100)}
          max={MAX_ZOOM * 100}
          value={Math.round(crop.zoom * 100)}
          onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) / 100 })}
          onPointerUp={() => commit(latest.current)}
          onKeyUp={() => commit(latest.current)}
        />
        <button onClick={() => setAndCommit({ zoom: zMin, cx: 0.5, cy: 0.5 })}>전체 보기</button>
        <button onClick={() => setAndCommit(DEFAULT_CROP)}>가득 채우기</button>
      </div>
      <small className="muted">그림을 끌어서 옮기고, 슬라이더·마우스 휠·두 손가락으로 확대/축소하세요.</small>
    </div>
  );
}

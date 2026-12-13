/**
 * 스마트폰 뒤로 가기(안드로이드 물리 버튼·제스처, 브라우저 뒤로)를 앱 안의 "취소/이전"으로 바꿉니다.
 *
 * 방법: 기록에 같은 주소의 칸(가드)을 몇 개 쌓아 두고, 뒤로 가기로 한 칸 내려올 때(popstate)
 * 화면에서 가장 위에 있는 취소 동작을 하나 실행합니다.
 *
 * 주의(크롬의 기록 조작 방지): 사용자가 화면을 누르지 않은 상태에서 pushState로 칸을 만들면
 * 크롬은 이 문서의 칸 전체를 "건너뛸 칸"으로 표시하고, 뒤로 가기 한 번에 앱을 통째로 나가 버립니다.
 * popstate 안에서 다시 쌓는 것도 여기에 걸립니다(v0.25.1의 문제). 그래서 칸은 화면을 누를 때
 * (click·keydown) 모자란 만큼만 채우고, 뒤로 가기를 처리할 때는 절대 새 칸을 만들지 않습니다.
 *
 * 처리 순서:
 *  1) 모달(.modal-bg)이 떠 있으면 바깥(배경) 누르기처럼 닫기(꼭 골라야 하는 창은 그대로 둠)
 *  2) useBack으로 등록된 처리(가장 나중에 켜진 것부터): 대상 고르기·끌기 취소, 편집 화면 닫기 등
 *  3) 앱의 기본 처리(이전 페이지로) — setRootBack
 *  4) 홈이면 "한 번 더 누르면 종료" 안내 후 맨 아래 칸으로 내려가 다음 뒤로 가기로 앱을 나갑니다
 */
import { useEffect, useRef } from 'react';

type Entry = { fn: () => boolean | void };
const stack: Entry[] = [];
let root: (() => boolean) | null = null;
let installed = false;
let toastEl: HTMLDivElement | null = null;
let toastTimer = 0;
let curHash = ''; // 지금 페이지의 #해시(기록 칸을 오갈 때 옛 해시로 돌아가지 않게)
let popping = false;
let exiting = false; // 종료 대기로 맨 아래 칸까지 내려가는 중

/** 쌓아 둘 가드 칸 수: 화면을 누르지 않고 연달아 뒤로 가기를 눌러도 이만큼은 앱 안에서 처리 */
const DEPTH = 6;

type AfState = { af: 'g'; i: number };
function level(st: unknown = history.state): number | null {
  const s = st as Partial<AfState> | null;
  return s && s.af === 'g' && typeof s.i === 'number' ? s.i : null;
}

/** 페이지 주소(#해시)만 바꿉니다. 기록 칸은 늘리지 않습니다. */
export function setHashQuiet(hash: string): void {
  curHash = hash;
  if (location.hash.slice(1) === hash) return;
  history.replaceState(history.state, '', `#${hash}`);
}

/** 앱의 기본 뒤로 처리(이전 페이지). 처리했으면 true, 더 갈 곳이 없으면(홈) false */
export function setRootBack(fn: (() => boolean) | null): void {
  root = fn;
}

function here(): string {
  return curHash ? `${location.pathname}${location.search}#${curHash}` : location.href;
}

/** 사용자가 화면을 누른 순간(click·keydown)에만 부릅니다: 모자란 가드 칸을 채움 */
function topUp(): void {
  if (exiting) return;
  hideToast();
  let i = level() ?? 0;
  if (level() === null) history.replaceState({ af: 'g', i: 0 } satisfies AfState, '', here());
  while (i < DEPTH) {
    i += 1;
    history.pushState({ af: 'g', i } satisfies AfState, '', here());
  }
}

/** 뒤로 가기 처리 중에 따라오는 hashchange(옛 칸의 해시)는 무시해야 합니다 */
export function isBackPopping(): boolean {
  return popping;
}

function hideToast(): void {
  window.clearTimeout(toastTimer);
  toastEl?.remove();
  toastEl = null;
}

function showExitToast(): void {
  hideToast();
  const el = document.createElement('div');
  el.className = 'save-toast back-exit-toast';
  el.setAttribute('role', 'status');
  el.textContent = '뒤로 버튼을 한 번 더 누르면 앱을 나가요';
  document.body.appendChild(el);
  toastEl = el;
  toastTimer = window.setTimeout(hideToast, 2500);
}

/** 화면 맨 위의 취소 동작 하나를 실행합니다. 처리했으면 true */
export function runBack(): boolean {
  const bgs = document.querySelectorAll<HTMLElement>('.modal-bg');
  if (bgs.length) {
    // 바깥(배경)을 누른 것처럼: 바깥 누르기로 닫히지 않는 창(꼭 골라야 하는 창)은 그대로 둡니다
    // 창 안에 data-back 표시된 버튼(예: 결과 창의 나가기)이 있으면 그 버튼을 누릅니다
    const bg = bgs[bgs.length - 1];
    (bg.querySelector<HTMLElement>('[data-back]') ?? bg).click();
    return true;
  }
  for (let i = stack.length - 1; i >= 0; i--) {
    const r = stack[i].fn();
    if (r !== false) return true;
  }
  return root ? root() : false;
}

let lastLevel = 0;
function onPop(e: PopStateEvent): void {
  const i = level(e.state);
  // 지금 칸의 주소를 지금 페이지로 맞추고, 곧 따라올 hashchange는 무시
  popping = true;
  window.setTimeout(() => (popping = false), 0);
  if (i === null) return; // 앱이 만들지 않은 칸(주소창에서 #를 직접 바꾼 경우 등)
  history.replaceState(e.state, '', here());
  const prev = lastLevel;
  lastLevel = i;
  if (exiting) {
    if (i === 0) exiting = false; // 맨 아래 칸에 도착: 다음 뒤로 가기는 앱을 나감
    return;
  }
  if (i >= prev) return; // 앞으로 가기
  if (runBack()) return;
  // 홈: 안내하고 맨 아래 칸으로 내려감 → 한 번 더 누르면 앱을 나갑니다(화면을 누르면 다시 채움)
  showExitToast();
  if (i > 0) {
    exiting = true;
    history.go(-i);
  }
}

/** 앱 시작 시 한 번 */
export function installBack(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // 시작할 때는 칸을 만들지 않습니다(사용자 조작 없이 만들면 크롬이 앱 전체를 건너뜀)
  if (level() === null) history.replaceState({ af: 'g', i: 0 } satisfies AfState, '', location.href);
  lastLevel = level() ?? 0;
  window.addEventListener('popstate', onPop);
  const fill = (e: Event) => {
    // 진짜 사용자 조작일 때만(뒤로 가기 처리 중 코드로 누른 click은 제외)
    if (!e.isTrusted) return;
    const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (ua && !ua.isActive) return;
    topUp();
    lastLevel = level() ?? 0;
  };
  window.addEventListener('click', fill, true);
  window.addEventListener('keydown', fill, true);
  window.addEventListener('pointerup', fill, true);
}

/**
 * active인 동안 뒤로 가기를 받아 handler를 실행합니다(나중에 켜진 것이 먼저).
 * handler가 false를 돌려주면 처리하지 않은 것으로 보고 아래로 넘깁니다.
 */
export function useBack(active: boolean, handler: () => boolean | void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const entry: Entry = { fn: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** 테스트용 */
export function _backStackSize(): number {
  return stack.length;
}

/**
 * 스마트폰 뒤로 가기(안드로이드 물리 버튼·제스처, 브라우저 뒤로)를 앱 안의 "취소/이전"으로 바꿉니다.
 *
 * 방법: 기록을 [기본, 가드] 두 칸으로 유지하고 늘 가드 칸에 머뭅니다. 뒤로 가기를 누르면 기본 칸으로
 * 내려오면서 popstate가 오고, 그때 화면에서 가장 위에 있는 취소 동작을 하나 실행한 뒤 가드를 다시 쌓습니다.
 * 처리 순서:
 *  1) 모달(.modal-bg)이 떠 있으면 바깥(배경) 누르기처럼 닫기(꼭 골라야 하는 창은 그대로 둠)
 *  2) useBack으로 등록된 처리(가장 나중에 켜진 것부터): 대상 고르기·끌기 취소, 편집 화면 닫기 등
 *  3) 앱의 기본 처리(이전 페이지로) — setRootBack
 *  4) 홈이면 "한 번 더 누르면 종료" 안내 후 가드를 잠시 쌓지 않아 다음 뒤로 가기로 앱을 나갑니다
 */
import { useEffect, useRef } from 'react';

type Entry = { fn: () => boolean | void };
const stack: Entry[] = [];
let root: (() => boolean) | null = null;
let installed = false;
let armed = 0; // 종료 대기 중이면 타이머 id
let toastEl: HTMLDivElement | null = null;
let curHash = ''; // 지금 페이지의 #해시(기록 칸을 오갈 때 옛 해시로 돌아가지 않게)
let popping = false;

const GUARD = { af: 'guard' };
const BASE = { af: 'base' };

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

function pushGuard(): void {
  history.pushState(GUARD, '', here());
}

/** 뒤로 가기 처리 중에 따라오는 hashchange(기본 칸의 옛 해시)는 무시해야 합니다 */
export function isBackPopping(): boolean {
  return popping;
}

function disarm(): void {
  if (!armed) return;
  window.clearTimeout(armed);
  armed = 0;
  toastEl?.remove();
  toastEl = null;
  pushGuard();
}

function showExitToast(): void {
  toastEl?.remove();
  const el = document.createElement('div');
  el.className = 'save-toast back-exit-toast';
  el.setAttribute('role', 'status');
  el.textContent = '뒤로 버튼을 한 번 더 누르면 앱을 나가요';
  document.body.appendChild(el);
  toastEl = el;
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

function onPop(e: PopStateEvent): void {
  if ((e.state as { af?: string } | null)?.af === 'guard') return; // 앞으로 가기로 가드에 돌아옴
  // 기본 칸의 주소를 지금 페이지로 맞추고, 곧 따라올 hashchange는 무시
  popping = true;
  window.setTimeout(() => (popping = false), 0);
  history.replaceState(BASE, '', here());
  if (armed) {
    // 종료 대기 중인데 여기 왔다면 기록이 예상과 다름: 다시 가드를 쌓고 정상 처리
    window.clearTimeout(armed);
    armed = 0;
    toastEl?.remove();
    toastEl = null;
  }
  if (runBack()) {
    pushGuard();
    return;
  }
  // 홈: 안내만 하고 가드를 쌓지 않음 → 2초 안에 한 번 더 누르면 앱(브라우저 기록)을 나갑니다
  showExitToast();
  armed = window.setTimeout(disarm, 2000);
}

/** 앱 시작 시 한 번 */
export function installBack(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  if ((history.state as { af?: string } | null)?.af !== 'guard') {
    history.replaceState(BASE, '', location.href);
    pushGuard();
  }
  window.addEventListener('popstate', onPop);
  // 종료 대기 중에 화면을 만지면 다시 뒤로 가기를 앱 안에서 처리
  window.addEventListener('pointerdown', disarm, true);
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

// 기기 설정(localStorage): 배경, 이펙트·사운드, 디버그 모드
import { useSyncExternalStore } from 'react';

export interface Settings {
  /** 배경 프리셋 id 또는 'custom:<id>' */
  background: string;
  /** 배경을 어둡게 덮는 정도 0..0.9 */
  bgDim: number;
  effects: boolean;
  /** 이펙트 세기 0.5..1.5 */
  fxIntensity: number;
  screenShake: boolean;
  sound: boolean;
  volume: number;
  debug: boolean;
  showTokenToast: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  background: 'night',
  bgDim: 0.45,
  effects: true,
  fxIntensity: 1,
  screenShake: true,
  sound: true,
  volume: 0.6,
  debug: false,
  showTokenToast: true,
};

const KEY = 'artforge.settings.v1';
let settings: Settings = load();
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function getSettings() {
  return settings;
}

export function updateSettings(p: Partial<Settings>) {
  settings = { ...settings, ...p };
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((l) => l());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings,
  );
}

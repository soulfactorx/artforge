import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 로 두면 Tauri(데스크톱)·Capacitor(모바일)에서 정적 파일로 그대로 불러올 수 있습니다.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { environment: 'node' },
});

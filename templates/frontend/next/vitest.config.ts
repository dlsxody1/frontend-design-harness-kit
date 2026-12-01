import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Next 프로젝트의 단위와 화면 시험. setupFiles는 vite 템플릿의 src/test/setup.ts, setup.dom.ts를 그대로 복사해 쓴다(README의 "시험(언제나)" 줄).
// 서버 컴포넌트(async 컴포넌트)는 RTL로 그리지 않는다:
// 서버 컴포넌트가 부르는 순수 함수와 데이터 함수를 node 시험으로, 상호작용은 클라이언트 잎 컴포넌트를 jsdom 시험으로 본다.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: ['src/**/*.test.ts'], setupFiles: ['src/test/setup.ts'] } },
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'], setupFiles: ['src/test/setup.ts', 'src/test/setup.dom.ts'] } },
    ],
  },
});

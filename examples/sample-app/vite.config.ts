import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// React Compiler를 켠다(rules/performance.md F2: 수동 useMemo, useCallback, memo를 쓰지 않는다).
// 끄려면 harness.config.json의 frontend.reactCompiler를 false로 하고 아래 babel 플러그인을 뺀다.
const REACT_COMPILER = true;

export default defineConfig({
  plugins: [react({ babel: { plugins: REACT_COMPILER ? [['babel-plugin-react-compiler', {}]] : [] } }), tailwindcss()],
  // 포트는 PORT 환경 변수로 바꾼다(실험에서 여러 복사본을 함께 띄울 때)
  server: { port: Number(process.env.PORT ?? 5173), strictPort: true },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        // 자주 바뀌지 않는 라이브러리를 앱 코드와 다른 조각에 둔다(F4: 앱을 고쳐도 라이브러리 조각의 캐시가 남는다)
        manualChunks(id) {
          if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (/node_modules[\\/]@tanstack[\\/]/.test(id)) return 'query';
          return undefined;
        },
      },
    },
  },
  test: {
    // 확장자로 환경을 가른다(T2): *.test.ts는 node(순수 함수, api), *.test.tsx는 jsdom(훅, 화면)
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: ['src/**/*.test.ts'], setupFiles: ['src/test/setup.ts'] } },
      { extends: true, test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'], setupFiles: ['src/test/setup.ts', 'src/test/setup.dom.ts'] } },
    ],
  },
});

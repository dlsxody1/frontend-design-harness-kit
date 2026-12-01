import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// harness.config.json의 frontend.reactCompiler와 같은 값으로 둔다(rules/performance.md F2).
// 켜면 수동 useMemo, useCallback, memo를 쓰지 않는다(린트 design/no-manual-memo).
const REACT_COMPILER = true;

export default defineConfig({
  plugins: [react({ babel: { plugins: REACT_COMPILER ? [['babel-plugin-react-compiler', {}]] : [] } })],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        // 자주 바뀌지 않는 라이브러리를 앱 코드와 다른 조각에 둔다(F4). 함수 꼴로 써야 react-dom/client까지 들어간다.
        // 무거운 라이브러리(그래프, 편집기, 엑셀)는 여기 넣지 말고 쓰는 화면에서 import()로 늦게 불러온다.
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

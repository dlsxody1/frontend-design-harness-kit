# 프론트엔드 설정 템플릿

설치 질문 8차(`skills/harness-setup/SKILL.md`)의 답에 맞는 것만 프로젝트로 복사한다. 이 폴더의 코드는 표본 앱(`examples/sample-app`)에서 시험과 빌드를 통과한 코드를 일반화한 것이다. 규칙의 정본은 `rules/architecture.md`(A), `performance.md`(F), `testing.md`(T), `seo.md`(G)다.

| 답 | 복사할 것 | 프로젝트 자리 |
| --- | --- | --- |
| 프레임워크 React(Vite) | `vite/vite.config.ts` | 프로젝트 루트(기존 파일이 있으면 `build`, `test` 절만 합친다) |
| | `vite/tsconfig.json` | 루트. 기존 설정에 `strict`, `noUncheckedIndexedAccess`만 합쳐도 된다 |
| | `vite/STRUCTURE.md` | 프로젝트 문서 자리. 폴더와 층 설명 |
| 프레임워크 Next.js | `next/next.config.ts`, `next/vitest.config.ts` | 루트 |
| | `next/STRUCTURE.md` | 프로젝트 문서 자리 |
| SEO 필요(`frontend.seo`) | `next/lib/seo.ts`, `next/app/sitemap.ts`, `next/app/robots.ts`, `next/app/layout.tsx` | `src/lib/`, `src/app/` |
| 시험(언제나, Vite와 Next 모두) | `vite/src/test/setup.ts`, `vite/src/test/setup.dom.ts` | `src/test/` (Next의 `vitest.config.ts`도 이 두 파일을 읽는다) |
| | `vite/src/mocks/*` | `src/mocks/` (핸들러는 프로젝트 API로 바꾼다) |
| | `test-utils/renderWithProviders.tsx`, `test-utils/renderCount.tsx` | `src/test/` |
| 서버 상태 TanStack Query | `state/tanstack-query/queryClient.ts`, `state/tanstack-query/queries.example.ts` | `src/app/`, 한 기능만 쓰는 자료는 `src/features/<기능>/queries.ts`, 둘 이상의 기능이 쓰는 자료는 `src/hooks/queries/<자료>.ts`(표본 앱 예) |
| 클라이언트 상태 Zustand | `state/zustand/uiStore.ts` | `src/stores/` |
| 클라이언트 상태 Context | `state/context/UiContext.tsx` | `src/app/` 또는 기능 폴더 |

## 의존성 (표본 앱에서 쓴 판)

- 시험: `vitest@3.2.7`, `jsdom@26.1.0`, `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`, `@testing-library/user-event@14.6.12`, `@testing-library/jest-dom@6.10.0`, `msw@2.15.0`
- React Compiler(`frontend.reactCompiler: true`): `babel-plugin-react-compiler@1.0.0`, React 19
- TanStack Query: `@tanstack/react-query@5.107.1`

MSW 서비스 워커는 `npx msw init public --save`로 만든다.

## 알아 둘 함정

- **jsdom과 fetch의 AbortSignal**: jsdom은 전역 AbortController를 바꾸는데 Node의 fetch는 jsdom의 signal을 받지 않는다. 쿼리 함수가 `signal`을 넘기면 jsdom 시험에서 요청이 실패한다. `setup.dom.ts`가 MSW가 fetch를 감싼 뒤 그 바깥에서 signal을 떼어 낸다. setupFiles 순서는 `setup.ts`(MSW) 다음 `setup.dom.ts`다.
- **manualChunks**: 객체 꼴(`{ react: ['react', 'react-dom'] }`)로 쓰면 `react-dom/client`가 앱 진입 조각에 남는다. 함수 꼴로 `node_modules` 경로를 본다(`vite.config.ts`).
- **목 서버를 첫 화면에 넣지 않기**: `main.tsx`에서 `await import('./mocks/browser')`로 늦게 불러온다. 운영 빌드에서 목을 끄려면 그 줄을 `import.meta.env.DEV` 조건으로 감싼다.

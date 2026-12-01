# 성능 규칙 (F)

다시 그리기, 빌드 크기, 캐시 규칙이다. 근거 강도는 "관례"다. 측정 없이 최적화 코드를 늘리지 않는 것도 규칙에 든다(F2).

설정 `frontend.reactCompiler`가 메모 규칙을 가른다. 기본은 React 19와 React Compiler를 켠 상태다.

## F1. 다시 그리는 범위를 상태 자리로 줄인다

- 규칙:
  - 상태는 그 상태를 쓰는 가장 낮은 컴포넌트에 둔다(A5). 자주 바뀌는 상태(입력 중인 글, 열림)를 화면 맨 위에 두지 않는다.
  - 자주 바뀌는 부분과 무거운 부분(표, 그래프)을 다른 컴포넌트로 가른다. 감싸는 컴포넌트가 상태를 가지면 무거운 자식은 `children`으로 받아 다시 그리지 않게 한다.
  - 전역 상태와 서버 상태는 선택자로 필요한 조각만 구독한다(Zustand 선택자, TanStack Query `select`, Redux `useSelector`). 스토어나 응답 전체를 구독하지 않는다.
  - Context 값이 바뀌면 그 Context를 읽는 모든 컴포넌트가 다시 그려진다. 자주 바뀌는 값은 Context로 나르지 않는다.
- 왜: 검색 칸에 한 글자를 칠 때마다 화면 전체와 표가 다시 그려지면 큰 목록에서 입력이 늦어진다. 표 깜빡임(M6)도 같은 원인에서 나왔다.
- 확인 방법: React DevTools Profiler의 "Highlight updates"로 칩 하나를 바꿀 때 어디까지 다시 그려지는지 본다. 요구 사항이면 렌더 횟수 시험(T6)을 둔다.
- 기계로 막는 법: 렌더 횟수 시험 도우미(`templates/frontend/test-utils/renderCount.tsx`). 구독 범위는 리뷰.
- 근거 강도: 관례.

## F2. 메모는 측정과 설정에 따라 쓴다

- 규칙:
  - Compiler 켜짐(`frontend.reactCompiler: true`): `useMemo`, `useCallback`, `memo`를 쓰지 않는다. Compiler가 처리하지 못한 곳을 측정으로 찾았을 때만 쓰고, 바로 위에 `// memo: <측정한 것>` 주석을 단다.
  - Compiler 꺼짐: `memo`로 감싼 자식에게 넘기는 객체, 배열, 함수와, 측정해서 비싼 계산만 메모한다. 모든 값을 습관처럼 감싸지 않는다.
  - 둘 다: 렌더와 무관한 설정(표의 열 정의, 선택지, 라벨 표)은 컴포넌트 밖 상수로 올린다(A4). 렌더마다 새로 만들지 않는다(C7).
- 왜: 습관적인 메모는 코드만 늘리고, 의존 배열이 틀리면 오래된 값을 그린다. Compiler가 켜져 있으면 수동 메모는 대부분 중복이다.
- 확인 방법: 메모를 더하기 전에 Profiler로 렌더 시간이나 횟수를 재고, 더한 뒤 다시 잰다. 보고에 두 숫자를 적는다.
- 기계로 막는 법: 린트 `design/no-manual-memo`(Compiler 켜짐일 때, `// memo:` 주석이 없는 메모), `design/no-render-recreated-config`(컴포넌트 안에서 만드는 `columns`, `options` 같은 설정. Compiler 꺼짐이면 error), Compiler 꺼짐이면 oxlint `react-perf/jsx-no-new-object-as-prop`, `jsx-no-new-array-as-prop`.
- 근거 강도: 관례.

## F3. 목록의 키는 안정된 id이고 긴 목록은 가상화한다

- 규칙: 목록 키는 자료의 id다. 배열 순번을 키로 쓰지 않는다. 한 번에 수백 줄 넘게 그리는 목록과 표는 가상화(보이는 줄만 그림)하거나 쪽으로 나눈다(M2의 결정을 따른다).
- 왜: 순번 키는 줄을 지우거나 정렬할 때 다른 줄의 상태(입력, 펼침)를 엉뚱한 줄에 붙인다.
- 확인 방법: 목 자료를 1,000줄로 늘려 스크롤과 입력이 늦지 않은지 본다.
- 기계로 막는 법: oxlint `react/no-array-index-key`. 가상화는 리뷰.
- 근거 강도: 관례.

## F4. 빌드는 나누고 예산을 둔다

- 규칙:
  - 경로마다 코드를 나눈다(Vite: `lazy`와 `Suspense`, Next: 경로가 기본으로 나뉜다).
  - 무거운 라이브러리(그래프, 편집기, 엑셀, PDF)는 쓰는 화면에서 동적 `import()`로 늦게 불러온다.
  - 트리 셰이킹이 되게 가져온다(`import { debounce } from 'es-toolkit'`). 묶음 전체 가져오기(`import _ from 'lodash'`)를 쓰지 않는다.
  - 번들 예산(`frontend.bundleBudget`)을 둔다. 첫 화면 js(gzip)와 조각 하나의 상한을 넘으면 실패다.
  - Vite면 `build.rollupOptions.output.manualChunks`로 React와 자주 바뀌지 않는 라이브러리를 앱 코드와 다른 조각에 둔다(앱을 고쳐도 라이브러리 조각의 캐시가 남게).
- 왜: 한 화면의 무거운 라이브러리가 첫 화면에 실리면 모든 사용자가 그 값을 치른다. 예산이 없으면 크기는 조금씩 늘어나 아무도 모르게 된다.
- 확인 방법: 빌드 뒤 `node design-harness/scripts/bundle-budget.mjs`를 돌린다. 새 의존성을 더하는 PR은 전후 크기를 보고에 적는다.
- 기계로 막는 법: `scripts/bundle-budget.mjs`(첫 화면과 조각별 gzip 크기를 예산과 비교).
- 근거 강도: 관례.

## F5. 캐시는 자료 종류마다 기준을 정한다

- 규칙:
  - 서버 상태: 자료 종류마다 `staleTime`(새로 불러올 때까지), `gcTime`(안 쓰는 캐시를 지울 때까지), 무효화 범위를 정해 `features/<기능>/queries.ts`에 적는다. 코드 표와 설정처럼 잘 안 바뀌는 자료는 길게, 목록은 짧게, 바꾼 직후에는 키 팩토리로 좁게 무효화한다.
  - 정적 자산: 빌드 파일 이름에 해시를 넣고(Vite와 Next 기본) 긴 캐시를 준다. `index.html`은 캐시하지 않는다.
  - Next.js: 서버 `fetch`마다 캐시 방식을 적는다(`cache: 'force-cache'`나 `next: { revalidate: n, tags: [...] }`나 `cache: 'no-store'`). 바꾸기 뒤에는 `revalidateTag`로 그 태그만 다시 만든다. 기본값에 기대지 않는다(판마다 기본이 바뀌었다).
- 왜: 기준 없는 캐시는 같은 자료를 화면마다 다시 부르거나, 바꾼 뒤에도 옛 값을 보인다.
- 확인 방법: 개발 도구의 네트워크 탭에서 같은 화면을 오가며 같은 요청이 되풀이되는지, 바꾼 뒤 목록이 새 값을 보이는지 본다.
- 기계로 막는 법: 없음. 리뷰 항목(쿼리 정의에 `staleTime`이 있는지).
- 근거 강도: 관례.

## F6. 이미지와 글꼴은 자리를 미리 잡는다

- 규칙: 이미지는 `width`와 `height`(또는 `aspect-ratio`)를 주고, 첫 화면 밖은 `loading="lazy"`다. Next면 `next/image`와 `next/font`를 쓴다. 웹 글꼴은 `font-display: swap`과 필요한 글자 범위만 싣는다(한글 글꼴은 크다. 부분 글꼴이나 가변 글꼴).
- 왜: 크기 없는 이미지와 늦게 온 글꼴은 화면을 밀어낸다(레이아웃 이동). L1의 측정도 웹 글꼴이 들어온 뒤에 한다.
- 확인 방법: 느린 네트워크 흉내로 첫 화면을 열어 밀림이 있는지 본다.
- 기계로 막는 법: 없음.
- 근거 강도: 관례.

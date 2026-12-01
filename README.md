# 프론트엔드 디자인 하네스

업무 웹앱(관리 화면, 목록 표와 편집 표, 신청과 승인, 도우미 대화 패널)의 화면을 AI 코딩 에이전트와 만들 때, 같은 실수를 되풀이하지 않게 하는 규칙, 린트, 점검 스크립트, 훅, 에이전트 정의 묶음이다. 새 고객사 프로젝트에 깔면 첫 화면부터 돌아간다.

한 프로젝트에서 3주 동안 프론트 개발과 디자인 담당자가 에이전트에게 되풀이해 지적한 실수 45건을 일반화했다. 근거와 횟수는 [docs/lessons.md](docs/lessons.md)에 있다.

## 1. 막는 실패

| 실패 유형 | 하네스의 장치 |
| --- | --- |
| 예시를 목록으로 읽음: 규칙의 예시만 고치고 같은 종류를 빠뜨린다 | 같은 종류 전수 목록 단계(rules/workflow.md P4), PR 양식의 전수 목록 칸, 리뷰어의 [전수 누락] |
| 금지 규칙만 있고 전수 확인이 없음: 새 곳만 지키고 옛 곳이 남는다 | 린트 `design/*` 24개, 공용 부품 계약(rules/component-contract.md) |
| 요청 밖 변경: 동작 수정에 모양 변경을 끼워 넣는다 | 보고와 PR의 요청 밖 변경 칸, 리뷰어의 [요청 밖] |
| 확인 범위와 주장 범위가 다름: 하지 않은 점검을 했다고 쓴다 | 훅 `stop-claims`, "실제 환경에서 확인하지 못한 것" 칸 |
| 실제 조건에서 보지 않음: 한 폭, 마우스만, 포커스 없이 본다 | `design-shots`, `responsive-audit`, `behavior-audit` |
| 리뷰가 요청한 동작만 봄 | `agents/code-reviewer.md`, 리뷰 뒤 머지(P9) |
| 긴 세션에서 언어와 지시가 흐름 | 훅 `prompt-language`(쓰기 전), `stop-language`(쓴 뒤), 이어받을 때 지시 재대조(P6) |
| 작은 변경에도 모든 점검을 돌려 토큰이 샌다 | `scripts/plan-checks.mjs`(바뀐 범위로 점검 고르기), 결과 캐시, docs/token-budget.md |
| 여러 작업자가 나눠 하면 결과를 한눈에 볼 수 없다 | 조정자 `agents/coordinator.md`, `scripts/final-report.mjs`(마지막 확인 페이지) |
| 폭만 재고 구조를 정하지 않음: 넓은 화면만 만들다 막바지에 휴대폰을 화면마다 덧댄다 | 모바일 구조 규칙(rules/mobile.md), 첫날 구조 바꿈 표(skills-map.md 3-3, impeccable `shape`와 `adapt`), 설치 질문 7차, 터치 폭 측정, 린트 `design/no-raw-viewport-check` |
| 규칙과 장치의 어긋남: 규칙이 바뀌어도 정의와 점검표가 옛 판 | 규칙 정본 한 곳(`rules/`), 바꿀 때 옮겨 적은 곳 함께 고치기(P14), 문서 중복 검사 시험(`scripts/test/docs.test.mjs`) |
| AI가 만든 티: 지시가 없으면 그라데이션, 카드 남발, 기본 팔레트, 이모지, 틀에 박힌 문구로 돌아간다 | 안티패턴 대체표(rules/anti-patterns.md X), slop 린트 4개, `slop-audit`(계산된 스타일 측정), 상태 캡처(`design-shots --states`), 평가자 보정 묶음(examples/calibration) |
| 한 파일에 불러오기, 계산, 상태, 그리기가 섞인다 | 코드 구조 규칙(rules/architecture.md A), 층 린트 `design/layer-imports` 등, 표본 앱 기준 구현(`examples/sample-app/src/features/books/`) |
| 다시 그리기, 번들 크기, 캐시가 기준 없이 흐른다 | 성능 규칙(rules/performance.md F), `no-manual-memo`, `no-render-recreated-config`, `bundle-budget`, 렌더 횟수 시험 도우미 |
| 시험이 없거나 구현 세부만 단언한다 | 시험 규칙(rules/testing.md T), Vitest, RTL, MSW 템플릿(templates/frontend) |
| 요청 밖 모양 변경이 리뷰에서만 걸린다 | `visual-diff`(바뀌지 않아야 할 화면의 픽셀 비교) |

## 2. 구성

```
rules/                    규칙 정본. 규칙 / 왜 / 확인 방법 / 기계로 막는 법 / 근거 강도
  layout.md (L)  appearance.md (S)  behavior.md (M)  wording.md (W)
  component-contract.md (C)  mobile.md (R)  workflow.md (P)
  architecture.md (A)  performance.md (F)  testing.md (T)  anti-patterns.md (X)  seo.md (G)
checklist/ui-checklist.md 화면 점검표 틀(M 동작, L 배치, S 모양, W 문구)
skills-map.md             단계별 디자인 스킬과 평가 칸 나누기, 설치 방법
agents/                   Claude Code 에이전트 정의: coordinator, implementer, ui-implementer, code-reviewer, design-reviewer, researcher, test-runner
skills/harness-setup/     설치할 때 사용자에게 차례로 물어 설정을 채우는 스킬
lint/                     oxlint JS 플러그인(ESLint 규칙 꼴), 예시 설정, 시험
scripts/                  Playwright 점검(design-shots, behavior-audit, responsive-audit, slop-audit, visual-diff, seo-audit),
                          번들 예산(bundle-budget), 점검 계획(plan-checks),
                          마지막 확인 페이지(final-report), 설치 답 적용(setup-apply), 문법 검사, 시험
hooks/                    Claude Code 훅: 언어(앞, 뒤), 확인 주장, 화면 파일 점검표, settings.json 조각
templates/                PR 본문, 작업 브리프, 이슈 가정 줄, CLAUDE.md 조각, 마지막 확인 페이지 틀
templates/frontend/       프론트 설정 틀: vite, next(메타데이터 포함), 상태 라이브러리별 시작 파일, 시험 도우미
docs/                     lessons(실패 유형과 근거), flow(흐름, md와 html), token-budget, model-routing, results(실험, md와 html)
examples/                 sample-app(기준 구현 겸 실험용 표본 앱: 도서 대여 관리), experiment(하네스 유무 비교 실행기),
                          calibration(평가자 보정 묶음: 정답 라벨을 단 slop 캡처)
harness.config.example.json  고객사마다 바꿀 값(한 파일)
```

### 린트 규칙

| 규칙 | 막는 것 | 규칙 번호 |
| --- | --- | --- |
| `design/no-fixed-content-width` | 업무 화면 본문의 고정 최대 폭(`max-w-[1280px]`, `max-w-screen-*`, `max-w-2xl` 이상, style `maxWidth`) | L3 |
| `design/no-dashed-border` | 점선 테두리(클래스, `strokeDasharray`, style) | S6 |
| `design/no-heavy-focus-style` | 포커스, 선택, 열림 상태의 2px 이상 링과 테두리, 바탕 채움 | S1 |
| `design/no-dot-before-badge` | 첫머리가 가운뎃점이나 글머리 점인 문자열, JSX 글 | S4 |
| `design/no-direct-document-listener` | 부품과 화면 파일에서 document에 mousedown, pointerdown, keydown을 직접 붙임 | C1, C2, C3 |
| `design/no-raw-aria-modal` | 공용 덮는 창 밖의 `aria-modal` | C3 |
| `design/no-relative-date` | 상대 시각 함수(`fromNow`, `formatDistance` 등), `Intl.RelativeTimeFormat`, "오늘 10:04" 꼴 글 | W1 |
| `design/no-hardcoded-style` | `className`과 `style`의 px, 16진 색, rgb, hsl, style의 숫자 길이 | S9 |
| `design/no-bulk-label` | 버튼 글자의 "일괄" | W2 |
| `design/no-class-combination` | 설정한 클래스 조합(예: 링크 색과 회색 hover 면) | S7 |
| `design/no-date-field-in-popover` | 떠 있는 창 부품 안의 날짜 칸 부품 | M8 |
| `design/no-raw-viewport-check` | 공용 좁은 폭 훅 밖에서 폭이 든 `matchMedia`, `innerWidth`, `outerWidth`로 창 폭을 직접 잼 | R2 |
| `design/layer-imports` | 층(`frontend.layers`) 방향을 거스르는 가져오기, domain의 `react`, 기능끼리 안쪽 파일 가져오기 | A1 |
| `design/no-fetch-in-component` | 화면과 부품 파일의 `fetch`, API 클라이언트(`frontend.apiClients`), useEffect 안 불러오기 | A3 |
| `design/no-effect-derived-state` | 본문이 setState 호출뿐인 useEffect(파생 값을 상태로 맞추기) | A5, A6 |
| `design/no-server-state-copy` | 쿼리 결과(`.data`)를 useState 처음 값으로 쓰거나 useEffect로 복사 | A5 |
| `design/no-inline-constant-map` | 컴포넌트 안의 라벨 표, 선택지 배열 리터럴 | A4 |
| `design/no-render-recreated-config` | 컴포넌트 안에서 렌더마다 새로 만드는 `columns`, `options` | F2, C7 |
| `design/no-manual-memo` | Compiler 켜짐(`frontend.reactCompiler`)에서 `// memo:` 이유 없는 `useMemo`, `useCallback`, `memo` | F2 |
| `design/client-boundary` | (Next) `'use client'` 파일의 서버 전용 모듈 가져오기, `page.tsx`와 `layout.tsx`의 `'use client'` | A7 |
| `design/no-off-token-class` | 토큰 파일에 없는 색 이름(Tailwind 기본 팔레트), `rounded-xl` 이상, 떠 있는 창 밖의 큰 그림자 | S10, X4, X10 |
| `design/no-slop-pattern` | 그라데이션, 글자 클립, 유리 효과, 왼쪽 색 막대, 대문자 머리말, hover 확대와 이동, `transition-all`, 반짝임, 이모지 | S11, X1, X2, X5, X7~X9 |
| `design/no-slop-copy` | "성공적으로", 문구 끝 느낌표, "Oops", "환영합니다", 홍길동, lorem, 틀에 박힌 빈 화면 문구 | W3, X12~X14 |
| `design/no-placeholder-asset` | 무작위 사진과 아바타 주소(placeholder, picsum, pravatar, unsplash 등) | X12 |

oxlint 내장 규칙도 예시 설정에서 켠다: `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`, `react/no-array-index-key`, `react/jsx-no-constructed-context-values`, `import/no-cycle`, `typescript/no-explicit-any`, `no-console`, `no-unused-vars`. Compiler를 끄면 설치 스크립트가 `react-perf/jsx-no-new-object-as-prop`, `jsx-no-new-array-as-prop`를 더한다(함수와 JSX prop 규칙은 흔한 코드에 모두 걸려 넣지 않는다).

- 규칙마다 `files`(적용 파일), `exclude`(기본: 시험과 story), `allow`(공용 장치 파일 같은 예외)를 받는다. 끄려면 oxlintrc에서 `"off"`나 설정의 `lint.<규칙>.enabled: false`.
- 옵션은 규칙 기본값, `harness.config.json`의 `lint.<규칙>`, oxlintrc 규칙 옵션 순으로 덮는다.
- 시험: `npm test`가 규칙마다 걸리는 예와 통과하는 예를 실제 oxlint로 돌린다(훅 시험도 함께 돈다).
- ESLint에서 쓰기: 규칙이 ESLint 꼴(meta, create, context.options, context.filename, context.cwd)이라 ESLint 9 flat config의 `plugins: { design: plugin }`로 넣을 수 있다. 하네스는 oxlint로만 시험했다.
- 기존 프로젝트: 설치 질문에서 기존 디자인 시스템을 쓴다고 답하면 그 시스템의 부품 폴더(답하지 않으면 shadcn `components.json`과 tsconfig 경로로 찾음)를 모양 규칙(포커스, 토큰 밖 값, slop 패턴 등)의 `allow`에 넣고, 포커스 모양은 기존 시스템을 따른다(S1 린트를 끔). 하네스 취향을 기존 디자인 시스템 부품에 걸지 않고, 새로 쓰는 화면 코드에만 건다. 처음에는 모든 규칙을 `warn`으로 넣는다.
- 한계: 클래스 문자열은 `className`(과 `class`)과 클래스 함수(`cn`, `clsx`, `cva` 등) 인자에서만 읽는다. 변수에 담아 둔 클래스 문자열, 열 정의, CSS 파일은 보지 않으므로 리뷰에서도 본다. 린트 통과는 그 패턴의 증거일 뿐 규칙 전체의 통과가 아니다.

### 점검 스크립트

모두 Playwright로 브라우저를 띄우고, 설정 파일로 고객사 차이를 받는다. 개발 서버가 떠 있으면 그대로 쓰고(내리지 않는다), 없으면 `devServer.startCommand`로 띄우고 끝날 때 내린다. 결과는 `project.outDir`(기본 `.design-review/`) 아래에 둔다.

| 스크립트 | 하는 일 | 결과 |
| --- | --- | --- |
| `scripts/design-shots.mjs` | 화면과 story를 정한 폭으로 찍고 axe 접근성 검사, 잘림과 넘침, 짧은 값 줄바꿈을 잰다 | png, `*.axe.json`, `*.overflow.json`, `manifest.json` |
| `scripts/behavior-audit.mjs` | 떠 있는 창(바깥, body Esc, 창 안 Esc, 포커스 복귀, [초기화], 테두리 색), 기간 달력 같은 날 두 번, 덮는 창(어두운 바깥, Esc, 포커스 복귀), 검색 칸 Esc를 실제 마우스 좌표 클릭과 키보드로 잰다 | `behavior.json`, `behavior.md` |
| `scripts/responsive-audit.mjs` | 설정 폭마다 문서 넘침, 잘린 글, 스크롤 안 말줄임, 짧은 값 줄바꿈, 같은 줄 카드 높이, 작은 누를 자리(기본 44px)를 잰다. `touch: true`인 폭은 터치 에뮬레이션으로 열고 가로로 넘치는 표(R4)와 16px 미만 입력 칸(R7)도 잰다 | `responsive.json`, `responsive.md` |
| `scripts/plan-checks.mjs` | git diff(또는 `--files`)로 바뀐 범위의 수준(문구만, 화면, 공용 부품, 업무 규칙, 전체)을 정하고 돌릴 점검, 맡길 작업자, 브리프에 넣을 규칙 번호를 낸다. 휴대폰에서 쓰는 제품인데 구조 바꿈 표가 없으면 그것부터 낸다 | 콘솔, `--json` |
| `scripts/final-report.mjs` | 바뀐 파일, 화면별 전후 캡처, 점검 요약, 조정자 메모를 모아 마지막 확인 페이지를 만든다 | `final-report.html`, `.json` |
| `scripts/setup-apply.mjs` | 설치 질문의 답을 설정과 규칙의 팀 합의 자리에 적고, oxlint 설정에 하네스 플러그인과 `design/*` 규칙을 합친다 | `harness.config.json`, `rules/` |
| `scripts/slop-audit.mjs` | 화면마다 계산된 스타일로 안티패턴(X)을 잰다: 그라데이션, 글자 클립, 유리 효과, 왼쪽 색 막대, 그림자 수, 카드 중첩, 글자 크기와 굵기와 모서리 가짓수, 토큰 밖 색, 이모지, 대문자 머리말, 아이콘 붙은 제목과 단추 비율, hover 변형, 가운데 정렬, 주 단추 수(설정 `selectors.primaryButton`이 있을 때). 기준은 설정 `slop` | `slop.json`, `slop.md` |
| `scripts/visual-diff.mjs` | 기준 캡처와 지금 캡처를 픽셀로 비교하고, 바뀌지 않아야 할 화면(`--changed`로 뺀 경로 밖)이 기준(`visualDiff.threshold`)을 넘으면 실패. `--save-baseline`으로 기준 저장 | `visual-diff.json`, `.md`, `*.diff.png` |
| `scripts/seo-audit.mjs` | (검색 노출) 경로마다 title, description, canonical, Open Graph, `lang`, robots, `h1` 수, JSON-LD, `/robots.txt`, `/sitemap.xml`. `--file`로 고정 HTML도 검사 | `seo.json`, `seo.md` |
| `scripts/bundle-budget.mjs` | 빌드 결과의 첫 화면 js와 조각별 gzip 크기를 `frontend.bundleBudget`과 비교 | `bundle.json` |
| `scripts/check-syntax.mjs` | 하네스의 js를 `node --check`로 문법 검사 | 콘솔 |

- 안전: 점검 스크립트는 이름이 `safety.neverClick`(저장, 승인, 삭제 등)이나 `safety.skipDownloads`에 걸린 단추를 누르지 않는다. 창을 여는 단추 후보는 `safety.dialogOpeners`에 걸린 것만 누른다. 목 서버에서 돌린다. 실제 데이터가 있는 서버에는 돌리지 않는다.
- 데이터 상태: `design-shots --states all`(또는 `empty,error`)은 경로 주소에 `states.param`(기본 `mockState`)을 붙여 불러오는 중, 오류, 0건, 많은 건, 긴 글을 찍는다. 목 핸들러가 이 파라미터로 시나리오를 고른다(rules/testing.md T4, 표본 앱 `src/mocks/scenario.ts`). 불러오는 중이 아닌 상태는 불러오는 중 표시(`selectors.busy`, 기본 `[aria-busy=true]`)가 사라질 때까지 기다린 뒤 찍는다(서버 상태 라이브러리가 다시 시도하는 동안 오류 화면 대신 불러오는 중을 찍지 않게).
- 결과 캐시: `design-shots`는 같은 작업 상태(HEAD와 커밋하지 않은 바뀜)에서 같은 대상, 폭, 역할을 이미 찍었으면 다시 찍지 않는다(`--no-cache`로 끈다).
- StrictMode 함정: 덮는 창의 포커스 복귀가 일부 창에서만 실패하면 개발 모드 StrictMode 때문일 수 있다. `behavior-audit --strict-off`(설정 `strictModeProbe`)로 이 브라우저에서만 StrictMode를 빼고 다시 잰다(rules/component-contract.md C3).
- 스크립트는 입력을 흉내 낸다. 실제 한글 입력기, 터치, 화면 읽기 프로그램은 따로 확인하고 보고에 구별해 적는다.

### 훅

| 훅 | 이벤트 | 하는 일 |
| --- | --- | --- |
| `hooks/prompt-language.mjs` | UserPromptSubmit, SubagentStart | 매 턴과 하위 에이전트 시작에 설정 언어로 쓰라는 한 줄을 넣는다(쓰기 전에 막는다) |
| `hooks/stop-language.mjs` | Stop, SubagentStop | 이번 턴에 사용자에게 쓴 모든 글 조각이 사용자 언어인지 비율로 잰다(지금은 한국어) |
| `hooks/stop-claims.mjs` | Stop, SubagentStop | 부르지 않은 스킬로 확인했다는 줄, 확인 도구를 쓰지 않은 턴의 확인 주장을 막는다 |
| `hooks/post-edit-screen.mjs` | PostToolUse(Edit, Write, MultiEdit) | 화면 파일을 고치면 세션에 적고, 처음 한 번 점검표와 전수 목록을 알린다 |
| `hooks/stop-checklist.mjs` | Stop | 화면 파일을 고친 세션이 `점검표:` 줄 없이 끝나면 막는다. 점검표 줄이 있어도 세션에서 화면 점검 스크립트(`hooks.screenCheckCommands`)를 한 번도 돌리지 않았으면 한 번 막는다 |

막을 때의 안내는 고칠 방법만 쓴다(P15). `stop_hook_active`이면 다시 막지 않는다.

## 3. 새 고객사 프로젝트에 까는 순서 (1시간 안에)

프로젝트 루트를 `<프로젝트>`라고 한다. 하네스는 `<프로젝트>/design-harness/`에 둔다(다른 이름이면 아래 경로와 훅 명령을 함께 바꾼다).

1. **하네스 복사(5분).** 이 저장소를 `<프로젝트>/design-harness/`로 복사한다(`git subtree`나 파일 복사). `node_modules`는 복사하지 않는다.
2. **의존성(5분).** 프로젝트의 프론트 `package.json`에 개발 의존성을 더한다: `@playwright/test`, `@axe-core/playwright`, `oxlint`. 이미 있으면 그 판을 쓴다. 브라우저가 없으면 `npx playwright install chromium`. 앱 쪽 시험과 상태 의존성(Vitest, Testing Library, MSW, 서버 상태 라이브러리, React Compiler 플러그인)은 9단계 템플릿이 정한다.
3. **설정(15분).** Claude Code에서 `harness-setup` 스킬을 부른다("하네스 설정"). 스킬이 프로젝트에서 찾을 수 있는 것을 먼저 찾고, 제품, 디자인 시스템, 부품 형태, 지원 폭, 표기, 도구, 팀 합의, 모바일 범위, 프론트 구조(프레임워크, 상태 라이브러리, React Compiler, 번들 예산, 검색 노출)를 몇 개씩 묻는다. 린트가 oxlint면 4단계의 설정 합치기와 첫 실행도 스킬이 한다. 답은 `scripts/setup-apply.mjs`가 `<프로젝트>/harness.config.json`과 규칙의 팀 합의 자리에 적고, `setup.completed`를 남겨 다음부터 다시 묻지 않는다. 스킬을 쓰지 않으면 `design-harness/harness.config.example.json`을 복사해 4절의 값을 손으로 고친다. 처음에는 `devServer`, `persona`, `routes.list` 세 개, `selectors.main`만 맞춰도 스크립트가 돈다. (5단계의 스킬 복사를 먼저 한다.)
4. **린트(10분).** 3단계의 설치 질문을 썼으면 스킬이 이 단계를 했다. 출력의 규칙별 위반 수와 `error`로 올린 규칙만 확인한다. 손으로 할 때는 프로젝트의 `.oxlintrc.json`에 `design-harness/lint/oxlintrc.example.json`의 `jsPlugins`, `settings`, `rules`를 합친다. `npx oxlint`를 돌려 처음 나온 위반 수를 기록한다. 기존 위반이 많으면 규칙을 `"warn"`으로 시작하고, 고친 뒤 `"error"`로 올린다. 공용 장치 파일(겹침 부품, 덮는 창 훅, 모달)은 `lint.<규칙>.allow`에 넣는다.
5. **에이전트, 훅, 스킬(10분).** `design-harness/agents/*.md`를 `<프로젝트>/.claude/agents/`로, `design-harness/skills/harness-setup/`을 `<프로젝트>/.claude/skills/harness-setup/`으로 복사한다. `design-harness/templates/CLAUDE.harness.md`를 프로젝트 `CLAUDE.md`(또는 AGENTS.md)에 붙인다. `design-harness/hooks/settings.example.json`의 `hooks`를 `<프로젝트>/.claude/settings.json`에 합친다. 훅 시험: `cd design-harness && npm install && npm test`.
6. **스킬(5분).** [skills-map.md](skills-map.md) 10절대로 디자인 스킬 플러그인을 설치한다. 하네스는 스킬을 복사해 두지 않고 출처 링크만 기억한다: [designer-skills](https://github.com/Owl-Listener/designer-skills), [impeccable](https://github.com/pbakaus/impeccable), 검색 노출이 필요할 때만 [claude-seo](https://github.com/AgriciDaniel/claude-seo).
7. **점검표와 규칙(5분).** `design-harness/checklist/ui-checklist.md`를 프로젝트 문서 자리로 복사하고, 설정 `project.checklist`를 그 경로로 바꾼다. 팀 규칙과 어긋나는 하네스 규칙(팀 합의의 예로 적은 것: M2, L9, S8, W1의 표기, P8, P9, P10)을 팀 합의로 바꾼다.
8. **첫 실행(5분).** 목 서버를 띄우고 화면 하나로 돌린다.
   ```
   node design-harness/scripts/design-shots.mjs --route /
   node design-harness/scripts/behavior-audit.mjs --route '^/$'
   node design-harness/scripts/responsive-audit.mjs --route '^/$'
   ```
   Git Bash에서는 `/`로 시작하는 인자가 Windows 경로로 바뀐다. `MSYS_NO_PATHCONV=1`을 앞에 붙이고, 그때는 스크립트 경로도 `C:/...` 꼴로 준다. PowerShell에서는 그대로 돈다.
9. **프론트 설정(10분).** 설치 질문 8차의 답에 따라 `setup-apply`가 출력한 템플릿(`templates/frontend/vite` 또는 `next`, `state/<라이브러리>`, `test-utils`)을 프로젝트에 복사한다. 무엇을 어디에 복사하는지는 [templates/frontend/README.md](templates/frontend/README.md)에 있다. 새 프로젝트면 표본 앱(`examples/sample-app`)의 배치를 그대로 따른다. 검색 노출이 필요하면 [skills-map.md](skills-map.md) 11절(claude-seo 플러그인, 선택)을 읽는다.
10. **첫 주(화면보다 먼저).** [skills-map.md](skills-map.md) 3절의 순서(토큰 뽑기, 테마, 부품 명세, 모바일 구조 바꿈 표, 패턴, 시스템 점검)로 디자인 시스템과 공용 장치(rules/component-contract.md C1 표, 좁은 폭 훅, 시트, 아래 탭 줄)를 만든다. 휴대폰에서 쓰는 제품이면 구조 바꿈 표(3-3)를 화면보다 먼저 만든다. 설정의 `components`, `tokens`, `selectors`를 실제 부품에 맞춘다.

## 4. 고객사마다 바꿀 곳 (`harness.config.json` 한 파일)

| 키 | 뜻 | 쓰는 곳 |
| --- | --- | --- |
| `project.language` | 사용자 언어(`ko`). 훅 언어 검사와 브라우저 locale | 훅, 스크립트 |
| `project.screenGlobs`, `sharedComponentGlobs` | 화면 파일과 공용 부품 파일 glob | 훅 |
| `project.checklist`, `outDir` | 점검표 경로, 결과 폴더 | 훅, 스크립트 |
| `devServer` | 목 모드 개발 서버 주소, 띄우는 명령, 응답 확인 경로 | 스크립트 |
| `storybook` | Storybook 주소와 띄우는 명령 | design-shots |
| `persona` | 목 계정 전환 방법(`localStorage`, `query`, `cookie`, `none`), 키, 역할 목록 | 스크립트 |
| `routes` | 화면 경로 목록(`list`), 라우트 파일에서 뽑기(`fromFile.path`, `pattern`), 뺄 경로(`exclude`), 경로 변수 예시(`params`) | behavior, responsive |
| `selectors` | 업무 영역, 떠 있는 창, 트리거, 덮는 창, 덮개, 검색 칸, 칩, 카드, 짧은 값, 기간 달력 트리거, 개발 도구, 초기화 단추 이름 | 스크립트 |
| `sidePanel` | 보조 패널을 여닫는 단추 이름 | 스크립트 |
| `components` | 공용 부품 이름과 파일(겹침 부품, 덮는 창 훅, 모달, 칩, 그리드, 표, 날짜 칸) | 문서, 린트 allow를 정할 때 |
| `tokens` | 토큰 파일, 입력 기본 테두리 색, 열림과 포커스 테두리 색(계산된 rgb) | behavior-audit |
| `widths`, `shotWidths` | 확인할 폭 목록(이름, 폭, 높이, 보조 패널 열림, 터치 에뮬레이션 `touch`), 찍을 폭 | 스크립트 |
| `mobile` | 휴대폰에서 하는 일(`scope`), 구조를 잡는 때(`when`), 목록과 편집 그리드의 휴대폰 꼴(`list`, `grid`), 구조 바꿈 표 경로(`structureDoc`) | plan-checks, 에이전트 |
| `minTouchTarget` | 작은 누를 자리 기준 px | responsive-audit |
| `dateFormat` | 날짜 표기 꼴, 짧은 값 정규식 | 문서, 스크립트 |
| `safety` | 누르지 않을 단추, 창 여는 단추 후보, 내려받기 단추(정규식) | 스크립트 |
| `strictModeProbe` | StrictMode를 끌 때 바꿀 모듈 주소와 글(선택) | behavior-audit `--strict-off` |
| `lint.<규칙>` | 린트 규칙 옵션(`files`, `allow`, `hint`, 규칙별 값) | 린트 |
| `hooks` | 언어 비율, 확인 낱말, 확인 도구 이름, 점검표 표시, 확인을 따질 스킬 이름 | 훅 |
| `commands` | 린트, 타입 검사, 빌드, 시험 명령(plan-checks가 점검 명령에 쓴다) | plan-checks |
| `routes.list[].source` | 그 경로를 여는 화면 파일(glob). 바뀐 화면 파일에서 경로를 찾는다 | plan-checks, final-report |
| `product`, `design`, `team` | 설치 질문의 답: 제품과 사용자, 부품 형태(표, 상세, 밀도, 모서리, 아이콘), 팀 합의(PR, 머지, 정본, 가정) | 에이전트가 읽는다 |
| `frontend` | 프레임워크(`vite`, `next`), 검색 노출(`seo`), 서버 상태와 클라이언트 상태와 폼 라이브러리, React Compiler(`reactCompiler`: true, false, 비우면 package.json의 `babel-plugin-react-compiler`와 next.config로 판정하고 못 찾으면 끔), API 클라이언트 이름, 층(`layers`: 이름, 파일 glob, 가져와도 되는 층, 금지 패키지. api, state, shared, domain, ui 순서로 위에서부터 처음 맞는 층. `src/`가 없는 프로젝트도 맞춘다. `lib/**`, `utils/**`는 shared로 어디서나 쓴다. 어느 층에도 맞지 않는 파일은 층 검사를 하지 않는다. 타입만 가져오는 줄은 의존으로 치지 않는다. Next 서버 컴포넌트(`app/` 아래 `'use client'` 없는 파일)는 api 층을 가져와도 된다), 번들 예산(`bundleBudget`) | 린트, plan-checks, setup-apply, bundle-budget, 에이전트 |
| `states` | 데이터 상태 시나리오 파라미터와 목록 | design-shots, slop-audit |
| `slop` | 안티패턴 측정 기준값(글자 크기, 굵기, 모서리 가짓수, 그림자 요소 수, 카드 중첩, 색 막대 폭, 아이콘 비율, 가운데 정렬 수), 기준 화면 갤러리 | slop-audit, design-reviewer |
| `visualDiff` | 픽셀 차이 기준, 기준 캡처 폴더 | visual-diff |
| `seo` | title과 description 길이 범위 | seo-audit |
| `setup` | 설치 질문을 마친 날짜. 있으면 harness-setup이 다시 묻지 않는다 | harness-setup |

이 파일 밖(규칙 문서, 스크립트, 린트 코드)에는 고객사 값을 쓰지 않는다. 고객사 값이 필요해지면 설정 키를 더한다.

## 5. 쓰는 흐름

흐름 그림은 [docs/flow.md](docs/flow.md)와 [docs/flow.html](docs/flow.html)에 있다.

1. 조정자(`agents/coordinator.md`, opus)가 요청 목록을 만들고 `scripts/plan-checks.mjs --files`로 점검 계획을 받는다.
2. 조각마다 `templates/brief.md`로 브리프를 쓴다. 작업자와 모델은 [docs/model-routing.md](docs/model-routing.md)대로 고른다(정해진 배치는 ui-implementer(haiku), 업무 규칙과 상태는 implementer(sonnet)). 공용 부품을 바꾸면 `agents/researcher.md`로 전수 목록을 먼저 만든다.
3. 작업자가 구현 스킬을 짚으며 만들고, 계획의 점검(린트, 스크립트, 점검표)으로 셀프 점검한다. 명령 실행은 `agents/test-runner.md`(haiku)가 요약해 돌려준다.
4. 조정자가 `agents/design-reviewer.md`(캡처와 측정 결과)와 `agents/code-reviewer.md`(diff와 요청 목록)를 따로 띄운다. 둘 다 구현자의 결론을 받지 않는다.
5. PR 본문은 `templates/pr-body.md`. 머지는 팀 규칙대로 사람이 정한다.
6. 조정자가 `scripts/final-report.mjs`로 마지막 확인 페이지(화면별 변경, 전후 캡처, 점수, 확인하지 못한 것, 남은 판단)를 만들어 Artifact 도구로 사용자에게 보인다.

토큰을 아끼는 방법은 [docs/token-budget.md](docs/token-budget.md), 하네스가 실제로 차이를 내는지 잰 실험은 [docs/results.md](docs/results.md)에 있다.

## 6. 이 하네스를 고칠 때

- 규칙은 `rules/`가 정본이다. 점검표, 에이전트 정의, 린트 메시지, 스킬 지도는 번호로 가리킨다. 규칙을 고치면 그 번호와 핵심 낱말로 저장소를 검색해 함께 고친다.
- 새 린트 규칙은 `lint/design-harness-plugin.js`에 더하고, 걸리는 예와 통과하는 예를 `lint/test/rules.test.mjs`에 더한다. 메시지는 고칠 방법과 규칙 번호를 쓴다.
- 문법 검사 `npm run check`, 시험 `npm test`.

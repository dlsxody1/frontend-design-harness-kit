---
name: harness-setup
description: 프론트엔드 디자인 하네스를 새 프로젝트에 깐 뒤 처음 한 번, 사용자에게 제품, 디자인 시스템, 부품 형태, 지원 폭, 표기, 도구, 팀 합의, 모바일 범위, 프론트 구조(프레임워크, 상태 라이브러리, React Compiler, 번들 예산)를 차례로 물어 harness.config.json과 규칙의 팀 합의 자리를 채우고, oxlint 설정에 하네스 린트 규칙을 합치고, 하네스 폴더를 프로젝트의 빌드와 린트에서 빼고, 기존 프로젝트면 첫 점검으로 기준선을 남긴다. "하네스 설정", "하네스 설치 질문", "harness setup", 또는 설정에 setup.completed가 없을 때 쓴다. 이미 설정이 끝났으면 다시 묻지 않는다.
---

# 하네스 설치 질문

하네스(`design-harness/`)를 프로젝트에 복사한 뒤 한 번 돈다. 이 파일은 프로젝트의 `.claude/skills/harness-setup/SKILL.md`로 복사해 쓴다. 답은 `scripts/setup-apply.mjs`가 설정과 규칙에 적는다. 사용자에게 하는 말은 사용자의 언어로 쓴다.

## 0. 이미 했는지 본다

`harness.config.json`을 읽는다. `setup.completed`가 있으면 "설정은 <날짜>에 끝났다"고 한 줄로 알리고 멈춘다. 사용자가 "다시 설정"을 요청했을 때만 1절부터 다시 한다(그때는 지금 값을 추천으로 보인다).

## 1. 묻기 전에 먼저 찾는다

질문을 줄이려고 프로젝트에서 알 수 있는 것은 먼저 찾아 추천값으로 쓴다. 찾은 것은 질문의 첫 선택지에 "(찾음)"으로 붙인다.

- `package.json`: react, vue, svelte, tailwindcss, vitest, jest, @playwright/test, msw, storybook, eslint, oxlint, typescript. `scripts`의 dev, lint, typecheck, test 명령.
- 프론트 구조(8차): `next`, `@tanstack/react-query`, `swr`, `@reduxjs/toolkit`(RTK Query는 `createApi`를 쓰는지), `zustand`, `jotai`, `react-hook-form`, `babel-plugin-react-compiler`(또는 vite, next 설정의 `reactCompiler`). `app/` 폴더와 `middleware.ts`가 있으면 Next.js App Router다.
- 토큰 파일 후보: `**/tokens.{css,json,ts}`, `**/theme.{css,ts}`, CSS 변수(`--`)가 많은 전역 CSS, tailwind 설정의 `theme`, `@theme`.
- 라우트 파일(`routes`, `router`, `app/**/page.tsx`), 공용 부품 폴더(`components/common`, `components/ui`), 모달, 서랍, 표, 그리드 부품 이름.
- 목 서버와 역할 전환: `msw`, `mock` 모드, `localStorage`나 주소 쿼리로 역할을 바꾸는 코드.
- 팀 규칙: `AGENTS.md`, `CLAUDE.md`, `.github/pull_request_template.md`, `CONTRIBUTING.md`. 팀 규칙에 이미 답이 있는 질문은 묻지 않고 그 답을 쓴다(출처를 요약에 적는다).

## 2. 차례로 묻는다

AskUserQuestion 도구로 한 번에 최대 4개씩, 아래 순서로 묻는다. 규칙:

- 선택지마다 짧은 설명을 붙이고, 추천을 첫 선택지에 두고 이름 끝에 "(추천)"을 붙인다. 추천은 1절에서 찾은 것, 없으면 아래 표의 기본값이다.
- 질문 머리에 "모르면 추천을 고르면 된다. 나중에 harness.config.json에서 바꿀 수 있다"를 한 번만 적는다.
- 사용자가 "모름", "아무거나", "기본값"이라고 하면 추천을 고른 것으로 본다. 기타(직접 입력)로 답하면 그 글을 그대로 쓴다.
- 1절에서 확실히 찾은 것(예: tailwind와 토큰 파일 하나)은 묻지 않고 요약에 "찾아서 넣음"으로 적는다.

| 차례 | 질문 | 선택지(첫째가 기본 추천) | 답 키 |
| --- | --- | --- | --- |
| 1 | 어떤 제품인가 | 업무 관리 화면 / 고객용 서비스 / 내부 도구 | `product.kind` |
| 1 | 누가 주로 쓰나 | 매일 오래 쓰는 사무 담당 / 가끔 쓰는 일반 사용자 / 소수 관리자 | `product.users` |
| 1 | 화면 언어 | 한국어 / 영어 / 일본어 | `language`(ko, en, ja) |
| 1 | 지원 폭과 모바일 범위 | 데스크톱 1280 이상 / 데스크톱과 태블릿 / 휴대폰까지 | `support`(desktop, tablet, mobile) |
| 2 | 디자인 시스템 | 기존 것을 쓴다 / 없으니 기존 화면에서 토큰을 뽑는다(tokenize) / 하네스 기본 이름으로 시작 | `designSystem.mode` |
| 2 | 토큰 파일 위치 | 찾은 후보들 / 아직 없음 | `designSystem.tokensFile` |
| 2 | (기존 디자인 시스템일 때) 디자인 시스템 부품 폴더 | 찾은 후보(`components.json`의 `aliases.ui`, `src/components/ui` 등) / 없음 | `designSystem.vendorGlobs`(하네스 모양 규칙을 이 폴더에 걸지 않는다) |
| 2 | (기존 디자인 시스템일 때) 포커스와 선택 모양 | 기존 시스템을 따른다(기본) / 하네스 S1(1px 테두리 색)으로 바꾼다 | `designSystem.focusStyle`(existing, harness) |
| 2 | 디자인 방향(인상, 밀도, 모서리와 깊이, 바탕, 움직임, 아이콘) | 이 표에서 묻지 않고 `design-consult` 스킬로 정한다(아래 설명) | `tone`, `density`, `corners`, `depth`, `background`, `motion`, `icons`, `designReasons` |
| 3 | 표 | 고치는 표는 그리드, 보는 목록은 테이블 / 읽기 테이블만 / 편집 그리드만 | `table`(both, table, grid) |
| 3 | 목록의 상세 | 오른쪽 서랍 / 가운데 창 / 별도 화면 | `detail`(drawer, modal, page) |
| 3 | 목록 나누기 | 서버 목록은 쪽 번호 / 끝까지 내리면 더 불러옴 / 한 번에 모두 | `paging`(pages, infinite, all) |
| 4 | 날짜 표기 | 2026-11-26 (목) / 2026-11-26 / 2026.11.26 / 11/26/2026 | `dateFormat`(iso-weekday, iso, dots, us) |
| 4 | 시각 표기 | 24시간 14:05 / 오전 오후 | `timeFormat`(24h, ampm) |
| 4 | 숫자 | 천 단위 쉼표 / 쉼표 없음 | `numbers`(comma, plain) |
| 4 | 상대 표기("3일 전") | 쓰지 않음 / 허용 | `relativeDates`(never, allowed) |
| 5 | 린트 | 찾은 것 / oxlint / ESLint / 없음 | `tools.lint` |
| 5 | 시험 도구 | 찾은 것 / vitest / jest / 없음 | `tools.test`, `tools.e2e` |
| 5 | 목 서버 | 찾은 것 / MSW / 개발 서버 목 모드 / 없음 | `mock.kind`, `mock.startCommand`, `mock.baseUrl` |
| 5 | 역할 전환 | 찾은 방법 / localStorage 키 / 주소 쿼리 / 쿠키 / 역할 없음 | `persona.method`, `persona.key`, `persona.roles` |
| 6 | PR을 열 때 | Ready로 연다 / 초안으로 연다 | `team.prState` |
| 6 | 머지 | 자동 리뷰와 사람 리뷰 뒤 사람이 / 자동 리뷰 뒤 작성자가 | `team.merge` |
| 6 | 화면의 정본 | 코드 / 디자인 파일 | `team.source` |
| 6 | 작업자가 정한 가정 | 이슈에 적고 진행 / 먼저 묻기 | `team.assumptions` |
| 7 | 휴대폰으로 무엇을 하나 | 조회와 결재만(승인, 반려, 한 건 신청) / 조회만 / 데스크톱과 같은 일 전부 / 쓰지 않음(데스크톱 전용) | `mobile.scope`(approve, view, full, none) |
| 7 | 모바일 구조를 언제 잡나 | 첫날 화면보다 먼저 구조 바꿈 표를 만든다 / 첫 화면을 만들 때 함께 | `mobile.when`(day1, firstScreen) |
| 7 | 휴대폰 폭의 목록 | 한 줄이 카드 하나 / 표를 두고 가로 스크롤 | `mobile.list`(cards, table) |
| 7 | 휴대폰의 편집 그리드 | 보기만, 편집은 넓은 화면에서 / 보기 카드와 한 건 편집 폼 | `mobile.grid`(viewOnly, form) |
| 8 | 검색 노출(검색 결과, 공유 미리보기)이나 서버 미들웨어(인증 리디렉트, 서버에만 둘 비밀)가 필요한가 | 둘 다 필요 없음 → React(Vite) / 검색 노출이 필요 → Next.js / 서버 미들웨어만 필요 → Next.js | `frontend.framework`(vite, next), `frontend.seo`(true, false) |
| 8 | 서버 상태(서버가 정본인 자료) 라이브러리 | TanStack Query / SWR / RTK Query / 없음 | `frontend.serverState`(tanstack-query, swr, rtk-query, none) |
| 8 | 전역 UI 상태 라이브러리 | 없음(지역 상태와 URL로 충분) / Zustand / Redux Toolkit / Context(Jotai는 기타로 받는다) | `frontend.clientState`(none, zustand, jotai, redux-toolkit, context) |
| 8 | 폼 | React Hook Form / 라이브러리 없음 | `frontend.form`(react-hook-form, none) |
| 8 | React Compiler | 쓴다(수동 메모를 쓰지 않는다) / 쓰지 않는다(필요한 곳만 수동 메모, react-perf 린트) | `frontend.reactCompiler`(true, false) |
| 8 | 랜딩페이지(마케팅, 회사와 제품 소개)를 이 프로젝트에서 만드나 | 만들지 않음 / 만든다(경로와 폴더를 적는다, 예: `/`, `/pricing`, `src/app/(marketing)/**`) | `landing.routes`(정규식), `landing.files`(glob) |
| 8 | 번들 예산(gzip) | 첫 화면 180KB, 조각 120KB / 첫 화면 250KB, 조각 200KB / 직접 입력 | `frontend.bundleBudget`(initialKb, chunkKb) |

- 2차의 디자인 방향은 선택지만 늘어놓고 묻지 않는다. 사용자가 무엇이 좋은 디자인인지 모를 수 있고, 취향이 분명할 수도 있다. `design-consult` 스킬(skills/design-consult/SKILL.md)로 넘겨, 1차 답(제품, 사용자, 지원 폭)을 맥락으로 삼아 원리와 상황을 설명하며 고르게 한다. 디자인 시스템이 정한 항목은 묻지 않는다. 상담의 답도 같은 답 파일에 적는다. 아이콘(`icons`)도 상담에서 정하므로 3차에서 다시 묻지 않는다.
- 5차의 명령(개발 서버 주소, 목 모드 명령, 역할 키와 역할 목록)은 1절에서 찾은 값을 보여 주고 맞는지만 묻는다. 찾지 못했으면 기타 입력으로 받는다.
- 제품 이름은 package.json의 이름이나 README 제목을 쓰고 묻지 않는다.
- 7차는 1차에서 "데스크톱 1280 이상"을 골랐어도 묻는다. 막바지에 휴대폰 지원이 필요해져 화면마다 덧대는 일을 막으려는 질문이다(rules/mobile.md R1). 첫 질문 "휴대폰으로 무엇을 하나"에 "쓰지 않음"이면 나머지 7차 질문은 묻지 않는다. 쓰지 않음이 아니면 지원 폭은 휴대폰까지로 올라간다(setup-apply가 한다).
- 8차는 1절에서 찾은 라이브러리가 있으면 그것을 "(찾음)"으로 첫 선택지에 둔다. 이미 쓰는 라이브러리를 바꾸자고 하지 않는다. 프레임워크 질문의 추천은 업무 웹앱이면 React(Vite)다(rules/architecture.md A7). 이미 Next.js 프로젝트면 묻지 않고 next로 적고, 검색 노출이 필요한지만 묻는다.
- 8차에서 검색 노출이 필요하다고 답하면 메타데이터 문구를 만들 때 외부 플러그인 `claude-seo`(https://github.com/AgriciDaniel/claude-seo, skills-map.md 11절)를 쓸 수 있다고 알린다. 설치를 권하기 전에 두 가지를 함께 말한다: (1) 이 플러그인은 Read, Write, Edit, Grep, Glob 호출마다 Python 훅을 돌린다. Python이 있어야 하고, 파일 도구마다 지연이 붙고, 하네스 훅과 함께 돈다. (2) 설치 전에 skill-scout로 보안 점검을 하고, 설치는 사용자가 승인한 뒤에만 사람이 한다. 플러그인이 없어도 하네스의 rules/seo.md와 `scripts/seo-audit.mjs`는 돈다.
- 8차에서 랜딩페이지를 만든다고 답하면 skills-map.md 13절의 taste-skill(https://github.com/Leonxlnx/taste-skill)을 알린다. 설치를 권하기 전에 함께 말한다: (1) 스킬을 부르면 Stop 훅이 마감 관문(`gate.mjs`)을 돌려 끝내기를 막을 수 있고, 시스템 Chrome이나 Edge와 Node 22 이상이 필요하다. (2) 랜딩 경로에서는 부딪히는 항목(바탕 그라데이션과 효과, hover 들림과 확대, 카드 안 도식, 모서리와 그림자)만 taste-skill을 따른다(rules/anti-patterns.md "랜딩 예외"). (3) 설치는 사용자가 승인한 뒤 사람이 한다. Next면 `app/` 아래 `(marketing)`, `(site)`, `(landing)` 같은 무리 폴더를 찾아 `landing.files`의 추천으로 보인다.
- 5차에서 린트를 oxlint로 답하면(찾았거나 골랐으면) 린트 연결을 따로 묻지 않고 3절에서 한다(`lint.apply: true`). ESLint면 3절의 안내만 보인다.

## 3. 적는다

1. 답을 `.design-review/setup-answers.json`에 위 "답 키" 꼴로 쓴다(`scripts/setup-apply.mjs` 머리의 꼴).
2. `node design-harness/scripts/setup-apply.mjs --answers .design-review/setup-answers.json`을 돌린다. 스크립트가 할 일:
   - `harness.config.json`이 없으면 예시에서 만들고, 답을 `product`, `project.language`, `widths`, `shotWidths`, `minTouchTarget`, `tokens.file`, `design`, `dateFormat`, `commands`, `devServer`, `persona`, `team`, `hooks.language`에 적는다.
   - 규칙의 팀 합의 자리(M2 목록 나누기, W1 날짜 표기, P8 가정과 PR 상태, P9 머지, P10 화면 정본)에 `- 이 팀의 합의: ...` 줄을 적는다.
   - 7차 답을 `mobile`에 적고, 휴대폰과 태블릿 폭에 `touch: true`를 붙이고, R1의 팀 합의 자리에 적는다.
   - 8차 답을 `frontend`에 적고(층과 API 클라이언트 목록은 예시 값을 둔다), rules/architecture.md의 A7(프레임워크)과 라이브러리별 규약에서 고른 항목, rules/performance.md의 F2(React Compiler)에 합의 줄을 적는다. React Compiler를 쓰지 않으면 oxlint 설정에 `react-perf` 규칙을 warn으로 합친다. 복사할 템플릿(`templates/frontend/<framework>`, `state/<라이브러리>`, `test-utils`) 목록을 출력한다.
   - `lint.apply`이면 프로젝트의 oxlint 설정(`lint.configPath`, 기본 `.oxlintrc.json`)을 만들거나 합친다: 하네스 플러그인 경로, `settings.harness.config`, `design/*` 규칙. 처음에는 모두 `warn`으로 넣는다. 다른 플러그인과 규칙, 팀이 이미 정한 `design/*` 값은 그대로 둔다. 설정에 주석이 있어 JSON으로 읽지 못하면 고치지 않고 손으로 합치라고 알린다.
   - **프로젝트 구조를 찾는다.** 설정이 아직 예시 값(표본 앱의 `src/pages`, `/admin/users`)일 때만 바꾼다. Next면 `app/**/page.tsx`(또는 `src/app`)에서 `routes.list`를 만들고(`(무리)` 폴더는 주소에서 빼고, `[id]`는 `:id`, `[...slug]`와 `_폴더`, `api`는 뺀다), `project.screenGlobs`를 app 폴더로 바꾼다. 경로 변수가 있으면 `routes.params`에 예시 값을 넣으라고 알린다. 자료를 만들어야 열리는 화면(퍼즐 방, 결제 완료, 초대 받은 화면, 로그인 뒤 화면)이 있는지 묻고, 있으면 그 경로 항목에 준비 스크립트(`setup`)를 함께 만든다. 스크립트는 개발 서버의 API나 목 자료로 방을 만들고 열 주소를 돌려준다(harness.config.example.json의 routes 설명). 이 화면을 빼고 재면 가장 중요한 화면을 따로 점검하게 된다.
   - **하네스를 프로젝트 도구에서 뺀다.** 하네스를 프로젝트 안(`design-harness/`)에 두면 프로젝트의 도구가 하네스 파일까지 읽는다. tsconfig의 `**/*.ts`가 템플릿을 타입 검사해 `next build`가 깨지고, ESLint가 하네스 코드를 검사하고, Tailwind 4가 하네스 문서의 클래스를 제품 CSS에 넣는다. 스크립트는 tsconfig의 `exclude`, ESLint 평면 설정의 `globalIgnores`(없으면 배열 맨 앞 `ignores`), oxlint의 `ignorePatterns`, Tailwind 4.1 이상 CSS의 `@source not`, `.prettierignore`에 하네스 폴더를 끼워 넣는다. 글자 단위로 끼우므로 주석과 모양은 그대로다. 끼울 자리를 못 찾은 파일과 vitest, jest 설정은 손으로 할 줄을 출력한다. 출력의 "하네스 격리" 줄을 사용자에게 그대로 보인다.
   - `setup.completed`를 남긴다. 다음에는 0절에서 멈춘다.
3. **린트를 처음 돌린다.** oxlint 설정을 합쳤으면:
   - 출력에 "oxlint가 없다"가 있으면 `npm i -D oxlint`(프로젝트의 패키지 관리자에 맞춘다)를 돌려도 되는지 사용자에게 한 번 묻고, 좋다고 하면 돌린다.
   - `npx oxlint -c <설정> -f json`을 돌려 `design/*` 규칙마다 위반 수를 센다.
   - 위반이 0인 규칙을 `lint.errorRules`에 넣어 setup-apply를 다시 돌린다. 그 규칙들은 `error`로 올라가 새 위반을 막는다. 위반이 있는 규칙은 `warn`으로 두고, 규칙별 위반 수를 요약에 적는다(고친 뒤 올린다).
   - 공용 장치 파일(겹침 부품, 덮는 창 훅, 좁은 폭 훅)이 걸리면 `harness.config.json`의 `lint.<규칙>.allow`에 넣자고 알린다.
4. 스크립트 출력(적은 키, 규칙에 적은 줄, 린트 결과)을 사용자에게 요약해 보인다. 찾아서 넣은 값과 출처, 추천으로 고른 값을 구별해 적는다.

## 4. 기존 프로젝트면 첫 점검을 돌려 기준선을 남긴다

화면 코드가 이미 있는 프로젝트(1절에서 page 파일이나 화면 폴더를 찾았으면)는 설정을 마친 뒤 점검을 한 번 모두 돌린다. 지금 있는 문제를 고치려는 것이 아니라, 앞으로의 변경이 새로 만든 문제와 원래 있던 문제를 가르려는 것이다.

1. 프로젝트가 빌드되는지 본다(`npm run build` 같은 `commands.build`). 하네스를 넣은 뒤 빌드가 깨지면 3절 "하네스 격리" 출력에서 손으로 할 줄이 남았는지 먼저 본다.
2. 개발 서버(검색 노출이 켜져 있으면 운영 빌드 서버)를 띄우고 차례로 돌린다. `--route`를 주지 않으면 설정 routes 전부를 잰다.
   ```
   node design-harness/scripts/design-shots.mjs --name baseline
   node design-harness/scripts/behavior-audit.mjs --name baseline
   node design-harness/scripts/responsive-audit.mjs --name baseline
   node design-harness/scripts/slop-audit.mjs --name baseline
   node design-harness/scripts/seo-audit.mjs --name baseline      # frontend.seo가 true일 때
   node design-harness/scripts/bundle-budget.mjs                  # 빌드 뒤
   ```
3. 결과를 `.design-review/baseline.md`에 한 장으로 모은다: 린트 규칙별 위반 수(3절), 점검마다 실패 항목 수와 대표 예 두세 개(파일이나 요소, 규칙 번호), design-shots의 axe 위반(id와 수), 번들 크기와 예산.
4. 사용자에게 많이 걸린 순으로 다섯 줄 안팎으로 보인다. 고치기는 사용자가 고르게 한다(묻지 않고 고치지 않는다). 팀이 일부러 쓰는 모양이면 설정 `slop`이나 린트 규칙 값을 바꾸고 그 번호에 팀 합의 줄을 남기자고 알린다.

## 5. 이어서 할 일을 알린다

- 3절 출력의 "복사할 템플릿"을 프로젝트로 복사할지 묻는다. 좋다고 하면 이미 있는 파일은 덮지 않고 없는 파일만 복사하고, 덮지 않은 파일은 차이를 보이고 합칠지 묻는다. 템플릿이 요구하는 개발 의존성(vitest, @testing-library/react, msw 등)은 목록만 보이고, 설치는 사용자가 좋다고 할 때 돌린다.

- 디자인 시스템이 "토큰을 뽑는다"면 다음 단계로 `design-systems:tokenize`를 부를지 묻는다(skills-map.md 3절).
- `mobile.scope`가 `none`이 아니고 `mobile.when`이 `day1`이면, 디자인 시스템 다음 단계로 모바일 구조 바꿈 표(skills-map.md 3절 3-3: `impeccable:impeccable`의 `shape`와 `adapt`, 모바일 스킬)를 만들지 묻는다. 표를 만들면 경로를 `mobile.structureDoc`에 적는다. 비어 있는 동안 `plan-checks`는 화면 작업 앞에 이 단계를 낸다.
- 디자인 스킬 플러그인이 설치되지 않았으면(스킬 목록에 `ui-design:responsive-design` 같은 이름이 없으면) skills-map.md 10절의 출처 링크(designer-skills: https://github.com/Owl-Listener/designer-skills, impeccable: https://github.com/pbakaus/impeccable)와 설치 명령을 보인다. 플러그인 설치는 사람이 한다.
- `routes.list`, `selectors`, `components`가 아직 예시 값이면 첫 화면을 잴 때 맞춰야 한다고 알린다(README 3절의 8단계).
- 팀 규칙 파일(AGENTS.md 등)과 답이 다르면 팀 규칙이 먼저다. 다른 곳을 알리고 설정은 팀 규칙대로 둔다.

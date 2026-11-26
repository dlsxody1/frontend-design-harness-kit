---
name: harness-setup
description: 프론트엔드 디자인 하네스를 새 프로젝트에 깐 뒤 처음 한 번, 사용자에게 제품, 디자인 시스템, 부품 형태, 지원 폭, 표기, 도구, 팀 합의를 차례로 물어 harness.config.json과 규칙의 팀 합의 자리를 채운다. "하네스 설정", "하네스 설치 질문", "harness setup", 또는 설정에 setup.completed가 없을 때 쓴다. 이미 설정이 끝났으면 다시 묻지 않는다.
---

# 하네스 설치 질문

하네스(`design-harness/`)를 프로젝트에 복사한 뒤 한 번 돈다. 이 파일은 프로젝트의 `.claude/skills/harness-setup/SKILL.md`로 복사해 쓴다. 답은 `scripts/setup-apply.mjs`가 설정과 규칙에 적는다. 사용자에게 하는 말은 사용자의 언어로 쓴다.

## 0. 이미 했는지 본다

`harness.config.json`을 읽는다. `setup.completed`가 있으면 "설정은 <날짜>에 끝났다"고 한 줄로 알리고 멈춘다. 사용자가 "다시 설정"을 요청했을 때만 1절부터 다시 한다(그때는 지금 값을 추천으로 보인다).

## 1. 묻기 전에 먼저 찾는다

질문을 줄이려고 프로젝트에서 알 수 있는 것은 먼저 찾아 추천값으로 쓴다. 찾은 것은 질문의 첫 선택지에 "(찾음)"으로 붙인다.

- `package.json`: react, vue, svelte, tailwindcss, vitest, jest, @playwright/test, msw, storybook, eslint, oxlint, typescript. `scripts`의 dev, lint, typecheck, test 명령.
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
| 2 | 모서리와 그림자 | 작은 모서리, 그림자는 떠 있는 창에만 / 둥근 모서리, 옅은 그림자 / 각지고 그림자 없음 | `corners`(small, round, square) |
| 2 | 밀도 | 보통(컨트롤 36px) / 촘촘(32px) / 넉넉(40px) | `density`(normal, compact, comfortable) |
| 3 | 표 | 고치는 표는 그리드, 보는 목록은 테이블 / 읽기 테이블만 / 편집 그리드만 | `table`(both, table, grid) |
| 3 | 목록의 상세 | 오른쪽 서랍 / 가운데 창 / 별도 화면 | `detail`(drawer, modal, page) |
| 3 | 목록 나누기 | 서버 목록은 쪽 번호 / 끝까지 내리면 더 불러옴 / 한 번에 모두 | `paging`(pages, infinite, all) |
| 3 | 아이콘 | 뜻 있는 것만, 글자와 함께 / 좁은 도구 줄은 아이콘만 허용 / 쓰지 않음 | `icons`(meaningful, iconOnlyOk, none) |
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

- 5차의 명령(개발 서버 주소, 목 모드 명령, 역할 키와 역할 목록)은 1절에서 찾은 값을 보여 주고 맞는지만 묻는다. 찾지 못했으면 기타 입력으로 받는다.
- 제품 이름은 package.json의 이름이나 README 제목을 쓰고 묻지 않는다.

## 3. 적는다

1. 답을 `.design-review/setup-answers.json`에 위 "답 키" 꼴로 쓴다(`scripts/setup-apply.mjs` 머리의 꼴).
2. `node design-harness/scripts/setup-apply.mjs --answers .design-review/setup-answers.json`을 돌린다. 스크립트가 할 일:
   - `harness.config.json`이 없으면 예시에서 만들고, 답을 `product`, `project.language`, `widths`, `shotWidths`, `minTouchTarget`, `tokens.file`, `design`, `dateFormat`, `commands`, `devServer`, `persona`, `team`, `hooks.language`에 적는다.
   - 규칙의 팀 합의 자리(M2 목록 나누기, W1 날짜 표기, P8 가정과 PR 상태, P9 머지, P10 화면 정본)에 `- 이 팀의 합의: ...` 줄을 적는다.
   - `setup.completed`를 남긴다. 다음에는 0절에서 멈춘다.
3. 스크립트 출력(적은 키, 규칙에 적은 줄)을 사용자에게 요약해 보인다. 찾아서 넣은 값과 출처, 추천으로 고른 값을 구별해 적는다.

## 4. 이어서 할 일을 알린다

- 디자인 시스템이 "토큰을 뽑는다"면 다음 단계로 `design-systems:tokenize`를 부를지 묻는다(skills-map.md 3절).
- `routes.list`, `selectors`, `components`가 아직 예시 값이면 첫 화면을 잴 때 맞춰야 한다고 알린다(README 3절의 8단계).
- 팀 규칙 파일(AGENTS.md 등)과 답이 다르면 팀 규칙이 먼저다. 다른 곳을 알리고 설정은 팀 규칙대로 둔다.

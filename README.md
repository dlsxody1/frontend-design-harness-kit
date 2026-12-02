# 프론트엔드 디자인 하네스

**AI 코딩 에이전트가 만든 화면에서 "AI가 만든 티"와 되풀이 실수를 빼는 하네스.**
제품에 깔면 에이전트가 디자인과 프론트 코드를 같은 기준으로 만든다. 그 결과는 규칙, 린트, 실제 화면 측정, 독립 평가자가 네 겹으로 확인한다. 새 프로젝트와 기존 디자인 시스템이 있는 프로젝트 모두에 깔 수 있다.

```
규칙(rules/)  →  린트(design/* 24개)  →  실제 화면 측정(Playwright)  →  독립 평가자(design-reviewer, code-reviewer)
 무엇을 쓰고        코드에서 바로         계산된 스타일, 동작, 폭,          구현자의 결론을 받지 않고
 무엇을 피하나      막는다                상태, 번들, 픽셀 차이를 잰다      캡처와 diff만 본다
```

한 업무 웹앱 프로젝트에서 3주 동안 프론트 개발과 디자인 담당자가 에이전트에게 되풀이해 지적한 실수가 45건이다. 이것을 규칙으로 만들고([docs/lessons.md](docs/lessons.md)), 업계에서 흔한 AI 생성 화면의 징후와 프론트 구조, 성능, 시험 규약을 더했다.

## 무엇이 달라지나

같은 프롬프트(공용 부품이 없는 대시보드, 설정, 첫 실행 화면)를 하네스 없이, 하네스를 깔고 `claude -p`(sonnet)로 만들게 했다. 결과물은 어느 쪽인지 모르는 평가자가 봤다.

| 화면 | AI 티(0 없음 ~ 10 심함)<br>하네스 없음 → 있음 | 평가자 판정 | 기계 검사 |
| --- | --- | --- | --- |
| 첫 실행 | **5 → 2** | 하네스 쪽이 분명히 낫다 | 하네스 없는 쪽: 카드 3장, 주 단추 3개(`slop-audit` X18 실패) |
| 설정 | 2 → 1 | 하네스 쪽이 낫다 | 둘 다 통과 |
| 대시보드 | 2 → 1 | 하네스 쪽이 약간 낫다 | 둘 다 통과 |

프롬프트마다 한 번씩 돌린 작은 표본이다. 방식과 한계는 [docs/results.md](docs/results.md)에 있다.

## 무엇을 막나

| 영역 | 막는 것 | 규칙 | 기계 장치 |
| --- | --- | --- | --- |
| **AI 티** | 그라데이션, 유리 효과, 카드 남발, 왼쪽 색 막대, 이모지 아이콘, 대문자 머리말, 장식 움직임, 기본 팔레트, 주 단추 여럿, "성공적으로 저장되었습니다!", 없는 화면으로 가는 단추 | [X](rules/anti-patterns.md) 대체표, S10, S11, W3 | slop 린트 4개, `slop-audit`, 평가자 보정 묶음 |
| **모양** | 두꺼운 포커스, 서브 텍스트, 뜻 없는 아이콘, 점선, 토큰 밖 색과 px | [S](rules/appearance.md) | 린트, 캡처 평가 |
| **배치** | 잘림, 엉뚱한 줄바꿈, 고정 폭 본문, 숫자 열 정렬 | [L](rules/layout.md) | `responsive-audit`, `design-shots` |
| **동작** | 닫히지 않는 창, 포커스가 사라지는 창, 이어지지 않은 컨트롤 | [M](rules/behavior.md), [C](rules/component-contract.md) | `behavior-audit`(실제 마우스와 키보드) |
| **모바일** | 넓은 화면만 만들고 막바지에 휴대폰 덧대기 | [R](rules/mobile.md) | 터치 에뮬레이션 측정, 구조 바꿈 표 단계 |
| **코드 구조** | 한 파일에 불러오기, 계산, 상태, 그리기가 섞임, 서버 상태 복사, 파생 값을 상태로 | [A](rules/architecture.md) | 층 린트 `layer-imports` 등 8개 |
| **성능** | 기준 없는 메모, 넓은 다시 그리기, 커지는 번들, 기준 없는 캐시 | [F](rules/performance.md) | `no-manual-memo`, `bundle-budget`, 렌더 횟수 시험 |
| **시험** | 시험 없음, 구현 세부 단언, 행복한 경로만 | [T](rules/testing.md) | Vitest, RTL, MSW 틀, `design-shots --states` |
| **작업 방식** | 하지 않은 점검을 했다고 쓰기, 요청 밖 변경, 예시만 고치기 | [P](rules/workflow.md) | 끝내기 훅, `visual-diff`, 리뷰어 |
| **검색 노출** | 경로마다 같은 메타, 빠진 sitemap(선택) | [G](rules/seo.md) | `seo-audit` |

## 빠른 시작

```bash
# 1. 프로젝트 안에 하네스를 둔다
git subtree add --prefix design-harness https://github.com/dlsxody1/frontend-design-harness-kit main --squash

# 2. 점검 도구
npm i -D @playwright/test @axe-core/playwright oxlint && npx playwright install chromium

# 3. 에이전트, 설치 스킬, 훅을 프로젝트 .claude/에 복사(자세히는 아래 "설치 자세히")
```

그다음 Claude Code에서 **"하네스 설정"** 이라고 하면 `harness-setup` 스킬이 프로젝트를 먼저 살펴본 뒤 제품, 디자인 시스템, 지원 폭, 프레임워크, 상태 라이브러리 등을 차례로 묻는다. 프레임워크는 SEO나 서버 미들웨어가 필요하면 Next.js, 아니면 React다. 그 답으로 설정 파일과 oxlint 설정을 채운다.

디자인 스킬은 하네스에 복사해 두지 않고 출처만 기억한다. 프로젝트를 여는 사람마다 설치한다.

| 플러그인 | 쓰는 곳 | 설치 |
| --- | --- | --- |
| [designer-skills](https://github.com/Owl-Listener/designer-skills) | 디자인 시스템, 구현, 평가 | `/plugin marketplace add owl-listener/designer-skills` |
| [impeccable](https://github.com/pbakaus/impeccable) | AI 티 평가, 모바일 구조 | `/plugin marketplace add pbakaus/impeccable` |
| [claude-seo](https://github.com/AgriciDaniel/claude-seo) (선택) | 검색 노출 메타데이터 | `/plugin marketplace add AgriciDaniel/claude-seo` |
| [taste-skill](https://github.com/Leonxlnx/taste-skill) (선택) | 랜딩페이지와 회사 사이트. 랜딩 경로에서는 부딪히는 항목(바탕 효과, hover 들림, 카드 도식)만 이 스킬을 따른다 | `/plugin marketplace add Leonxlnx/taste-skill` |

플러그인별 `/plugin install` 명령과 단계별 스킬 쓰임은 [skills-map.md](skills-map.md) 10절에 있다.

### 디자인은 사용자와 정한다

폴더 구조와 프론트 코드 규칙은 하네스가 정한다. 디자인은 사용자의 제품에 맞아야 하므로 정답을 정해 두지 않는다. 에이전트는 `design-consult` 스킬로 먼저 제품 맥락(누가, 얼마나 자주, 어디서, 무엇을 하러, 어떤 인상)을 묻는다. 그다음 인상, 밀도, 모서리와 깊이, 바탕, 움직임, 아이콘을 하나씩 정한다.

- 선택지마다 원리와 어떤 상황에 맞는지를 말한다. 예: "매일 오래 표를 보는 분들이라 한 화면에 더 많이 보이는 촘촘한 쪽이 맞습니다."
- 취향이 분명한 사용자는 그 취향에서 출발하고, 잘 모르는 사용자에게는 맥락에 맞는 추천과 이유를 보인다.
- 말로 고르기 어려우면 같은 화면을 두세 가지로 바꿔 찍어 나란히 보인다(`scripts/design-compare.mjs`).
- 색은 추천 팔레트로 보인다. 브랜드 색이 있으면 거기서, 없으면 정한 인상에 맞는 [Color Hunt](https://colorhunt.co) 태그에서 후보를 받는다(`scripts/find-palettes.mjs`). 4색에 바탕, 글자, 주색 같은 역할을 붙이고, 대비 기준을 못 넘는 색은 조금 섞어 맞춘 뒤 견본과 실제 화면으로 보인다.
- 하네스가 기본으로 막는 모양(둥근 모서리와 그림자, hover 들림, 바탕 그라데이션)도 사용자가 원하면 대가를 한 번 설명하고 바꾼다. 고른 값에 맞춰 린트와 slop-audit 기준이 함께 바뀐다.
- 대비, 가짜 자료, 없는 링크, 주 단추 여럿은 취향이 아니라서 바꾸지 않는다.
- 고른 것과 이유는 `docs/design-decisions.md`에 이력으로 쌓인다. 구현자는 이 표를 따르고, 평가자는 사용자가 고른 것을 AI 티로 깎지 않는다.

### 레퍼런스부터 정한다

새 종류 화면을 만들기 전에 에이전트가 레퍼런스(참고할 화면 링크, 캡처, Figma)가 있는지 묻는다. 있으면 받아서 "가져올 것, 가져오지 않을 것"을 정리한다. 없으면 찾는 것을 도울지 묻는다. 도우면 직접 후보 3~5개를 골라 링크로 보인다. 사용자가 고른 것은 브리프와 평가 기준에 넣는다(`skills/design-reference`).

| 출처 | 잘 맞는 것 | 후보 목록 |
| --- | --- | --- |
| [Landingfolio](https://www.landingfolio.com) | 웹 랜딩, 헤더와 히어로 같은 컴포넌트, 업종별 첫인상 | `npm run refs -- --source landingfolio --category saas` |
| [What Was IT](https://wwit.design) | 국내 모바일 앱 화면 흐름, 한국어 문구와 밀도 | `npm run refs -- --source wwit --tag finance` |

저장소에는 링크만 남긴다. 바깥 사이트 캡처는 판단할 때 임시로만 본다(Landingfolio 약관은 복제와 재배포를 금지하고, 캡처의 권리는 원래 서비스에 있다).

### 기존 프로젝트에 깔 때

- 기존 디자인 시스템이 있다고 답하면 그 부품 폴더(예: shadcn `components/ui`)에는 하네스의 모양 규칙을 걸지 않는다. 부품 폴더는 `components.json`과 tsconfig 경로로 찾는다. 하네스 취향은 새로 쓰는 화면 코드에만 걸린다.
- 포커스와 선택 모양은 기존 시스템을 따른다.
- React Compiler 사용 여부는 package.json에서 찾는다. `src/`가 없는 Next, 서버 컴포넌트, `lib/`의 훅도 오탐하지 않는다.
- 린트는 처음에 모두 `warn`으로 들어가고, 위반이 0이 된 규칙부터 `error`로 올린다.
- 하네스 폴더는 프로젝트 도구에서 뺀다. 설치 스크립트가 tsconfig `exclude`, ESLint `globalIgnores`, oxlint `ignorePatterns`, Tailwind 4 `@source not`에 끼워 넣는다. 빼지 않으면 `next build`가 하네스 템플릿을 타입 검사하다 깨지고, 하네스 문서의 클래스가 제품 CSS에 들어간다.
- Next면 `app/**/page.tsx`에서 점검할 경로를 찾아 설정에 넣는다.
- 설정을 마치면 점검을 한 번 모두 돌려 지금 있는 문제를 `.design-review/baseline.md`에 남긴다. 앞으로의 변경이 새로 만든 문제와 원래 있던 문제를 가르는 기준이다.
- 공개 저장소 shadcn-admin(파일 224개)에서 설치부터 린트까지 시험했는데 린트는 1초 안에 끝났다.
- create-next-app 16으로 만든 작은 투두 앱에 깔아 설치부터 빌드, 린트, 화면 점검 다섯 가지와 번들 예산까지 돌렸다. 대충 짠 코드의 effect 안 불러오기, 파생 상태, 기본 팔레트, 그라데이션 글자, 이모지, 틀에 박힌 문구, 이름표 없는 입력 칸, 생성기 기본 메타 문구를 모두 잡았다.

## 쓰는 흐름

```
조정자(opus) ── plan-checks로 바뀐 범위에 맞는 점검만 고른다
   │             새 종류 화면이면 레퍼런스부터 묻는다(있으면 받고, 없으면 찾아 준다)
   │
   ├─ 작업자(sonnet, haiku) ── 순수 함수와 시험 → api와 목 → 훅 → 상수 → 그리기
   │                          린트, 시험, 화면 점검 스크립트로 스스로 점검
   │
   ├─ design-reviewer ── 캡처와 측정 결과만 보고 평가(구현자의 결론은 받지 않는다)
   ├─ code-reviewer ──── diff와 요청 목록만 보고 리뷰
   │
   └─ final-report ──── 화면별 전후 캡처, 점수, 확인하지 못한 것을 한 페이지로
```

자세한 흐름은 [docs/flow.md](docs/flow.md), 작업자와 모델 고르기는 [docs/model-routing.md](docs/model-routing.md), 토큰 아끼기는 [docs/token-budget.md](docs/token-budget.md)에 있다.

## 구성

```
rules/                 규칙 정본(규칙 / 왜 / 확인 방법 / 기계로 막는 법 / 근거 강도)
  layout(L) appearance(S) behavior(M) wording(W) component-contract(C) mobile(R) workflow(P)
  architecture(A) performance(F) testing(T) anti-patterns(X) seo(G)
checklist/             화면 점검표 틀
lint/                  oxlint JS 플러그인(ESLint 규칙 꼴), 예시 설정, 시험
scripts/               Playwright 점검, 점검 계획, 번들 예산, 마지막 확인 페이지, 설치 답 적용
hooks/                 Claude Code 훅(언어, 확인 주장, 점검표, 화면 점검)
agents/                coordinator, implementer, ui-implementer, code-reviewer, design-reviewer, researcher, test-runner
skills/                harness-setup(설치 질문), design-consult(디자인 상담), design-reference(레퍼런스 묻기와 찾기)
templates/             PR 본문, 작업 브리프, CLAUDE.md 조각, 마지막 확인 페이지 틀
templates/frontend/    프론트 설정 틀(vite, next와 메타데이터, 상태 라이브러리별 시작 파일, 시험 도우미)
examples/sample-app/   기준 구현(React 19, Compiler, TanStack Query, MSW, 층 배치, 시험 29개)
examples/experiment/   하네스 유무 비교 실행기
examples/calibration/  평가자 보정 묶음(정답 라벨을 단 slop 캡처)
docs/                  실패 유형과 근거, 흐름, 실험 결과, 모델 고르기, 토큰 예산
harness.config.example.json  프로젝트마다 바꿀 값(한 파일)
```

## 참고

<details>
<summary><b>린트 규칙 24개</b></summary>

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
| `design/no-slop-copy` | "성공적으로", 문구 끝 느낌표, "Oops", "환영합니다", "~해 보세요", 홍길동, lorem, 틀에 박힌 빈 화면 문구 | W3, X12~X14 |
| `design/no-placeholder-asset` | 무작위 사진과 아바타 주소(placeholder, picsum, pravatar, unsplash 등) | X12 |

oxlint 내장 규칙도 예시 설정에서 켠다: `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`, `react/no-array-index-key`, `react/jsx-no-constructed-context-values`, `import/no-cycle`, `typescript/no-explicit-any`, `no-console`, `no-unused-vars`. Compiler를 끄면 설치 스크립트가 `react-perf/jsx-no-new-object-as-prop`, `jsx-no-new-array-as-prop`를 더한다. 함수와 JSX prop 규칙은 흔한 코드에 모두 걸리므로 넣지 않는다.

- 규칙마다 `files`(적용 파일), `exclude`(기본: 시험과 story), `allow`(공용 장치 파일 같은 예외)를 받는다. 끄려면 oxlintrc에서 `"off"`나 설정의 `lint.<규칙>.enabled: false`.
- 옵션은 규칙 기본값, `harness.config.json`의 `lint.<규칙>`, oxlintrc 규칙 옵션 순으로 덮는다.
- 층은 api, state, shared, domain, ui 순서로 위에서부터 처음 맞는 층을 쓴다. `src/`가 없는 프로젝트도 맞추고, `lib/**`와 `utils/**`는 shared로 어디서나 쓴다. 어느 층에도 맞지 않는 파일은 층 검사를 하지 않는다. 타입만 가져오는 줄은 의존으로 치지 않는다. Next 서버 컴포넌트(`app/` 아래 `'use client'` 없는 파일)는 api 층을 가져와도 된다.
- ESLint에서 쓰기: 규칙이 ESLint 꼴(meta, create, context.options, context.filename, context.cwd)이라 ESLint 9 flat config의 `plugins: { design: plugin }`로 넣을 수 있다. 하네스는 oxlint로만 시험했다.
- 한계: 클래스 문자열은 `className`(과 `class`)과 클래스 함수(`cn`, `clsx`, `cva` 등) 인자에서만 읽는다. 변수에 담아 둔 클래스, 열 정의, CSS 파일은 보지 않는다. 그 몫은 `slop-audit`(계산된 스타일 측정)과 리뷰가 맡는다. 린트 통과는 그 패턴의 증거일 뿐 규칙 전체의 통과가 아니다.

</details>

<details>
<summary><b>점검 스크립트</b></summary>

모두 Playwright로 브라우저를 띄우고, 설정 파일로 프로젝트 차이를 받는다. 개발 서버가 떠 있으면 그대로 쓰고 내리지 않는다. 없으면 `devServer.startCommand`로 띄우고 끝날 때 내린다. 결과는 `project.outDir`(기본 `.design-review/`) 아래에 둔다.

| 스크립트 | 하는 일 | 결과 |
| --- | --- | --- |
| `scripts/design-shots.mjs` | 화면과 story를 정한 폭으로 찍고 axe 접근성 검사, 잘림과 넘침, 짧은 값 줄바꿈을 잰다. `--states`로 데이터 상태마다 찍는다 | png, `*.axe.json`, `*.overflow.json`, `manifest.json` |
| `scripts/behavior-audit.mjs` | 떠 있는 창(바깥, body Esc, 창 안 Esc, 포커스 복귀, [초기화], 테두리 색), 기간 달력 같은 날 두 번, 덮는 창(어두운 바깥, Esc, 포커스 복귀), 검색 칸 Esc를 실제 마우스 좌표 클릭과 키보드로 잰다 | `behavior.json`, `behavior.md` |
| `scripts/responsive-audit.mjs` | 설정 폭마다 문서 넘침, 잘린 글, 스크롤 안 말줄임, 짧은 값 줄바꿈, 같은 줄 카드 높이, 작은 누를 자리(기본 44px)를 잰다. `touch: true`인 폭은 터치 에뮬레이션으로 열고 가로로 넘치는 표(R4)와 16px 미만 입력 칸(R7)도 잰다 | `responsive.json`, `responsive.md` |
| `scripts/slop-audit.mjs` | 화면마다 계산된 스타일로 안티패턴(X)을 잰다: 그라데이션, 글자 클립, 유리 효과, 왼쪽 색 막대, 그림자 수, 카드 중첩, 글자 크기와 굵기와 모서리 가짓수, 토큰 밖 색, 이모지, 대문자 머리말, 아이콘 붙은 제목과 단추 비율, hover 변형, 가운데 정렬, 주 단추 수(설정 `selectors.primaryButton`이 있을 때). 기준은 설정 `slop` | `slop.json`, `slop.md` |
| `scripts/visual-diff.mjs` | 기준 캡처와 지금 캡처를 픽셀로 비교하고, 바뀌지 않아야 할 화면(`--changed`로 뺀 경로 밖)이 기준(`visualDiff.threshold`)을 넘으면 실패. `--save-baseline`으로 기준 저장 | `visual-diff.json`, `.md`, `*.diff.png` |
| `scripts/seo-audit.mjs` | (검색 노출) 경로마다 title, description, canonical, Open Graph, `lang`, robots, `h1` 수, JSON-LD, `/robots.txt`, `/sitemap.xml`. `--file`로 고정 HTML도 검사 | `seo.json`, `seo.md` |
| `scripts/bundle-budget.mjs` | 빌드 결과의 첫 화면 js와 조각별 gzip 크기를 `frontend.bundleBudget`과 비교 | `bundle.json` |
| `scripts/plan-checks.mjs` | git diff(또는 `--files`)로 바뀐 범위의 수준(문구만, 화면, 공용 부품, 업무 규칙, 빌드 설정, 검색 노출, 전체)을 정하고 돌릴 점검, 맡길 작업자, 브리프에 넣을 규칙 번호를 낸다 | 콘솔, `--json` |
| `scripts/final-report.mjs` | 바뀐 파일, 화면별 전후 캡처, 점검 요약, 조정자 메모를 모아 마지막 확인 페이지를 만든다 | `final-report.html`, `.json` |
| `scripts/setup-apply.mjs` | 설치 질문의 답을 설정과 규칙의 팀 합의 자리에 적고, oxlint 설정에 하네스 플러그인과 규칙을 합친다 | `harness.config.json`, `rules/` |
| `scripts/find-palettes.mjs` | Color Hunt 태그나 브랜드 색에서 팔레트 후보를 받아 역할을 붙이고 대비를 맞춰 견본 페이지와 화면 비교 변형을 만든다 | `palettes-<이름>/palettes.html`, `variants.json` |
| `scripts/design-compare.mjs` | 디자인 상담에서 같은 화면을 변형(CSS 덧씌우기)마다 찍어 한 페이지에 나란히 놓는다 | `compare-<이름>/compare.html` |
| `scripts/find-references.mjs` | Landingfolio 업종과 컴포넌트, What Was IT 분야와 RSS에서 레퍼런스 후보의 제목과 링크를 낸다. 캡처는 받지 않는다 | 콘솔, `--json` |
| `scripts/check-syntax.mjs` | 하네스의 js를 `node --check`로 문법 검사 | 콘솔 |

- 안전: 점검 스크립트는 이름이 `safety.neverClick`(저장, 승인, 삭제 등)이나 `safety.skipDownloads`에 걸린 단추를 누르지 않는다. 창을 여는 단추 후보는 `safety.dialogOpeners`에 걸린 것만 누른다. 목 서버에서 돌리고 실제 데이터가 있는 서버에는 돌리지 않는다.
- 데이터 상태: `design-shots --states all`(또는 `empty,error`)은 경로 주소에 `states.param`(기본 `mockState`)을 붙여 불러오는 중, 오류, 0건, 많은 건, 긴 글을 찍는다. 목 핸들러가 이 파라미터로 시나리오를 고른다(rules/testing.md T4, 표본 앱 `src/mocks/scenario.ts`). 불러오는 중이 아닌 상태는 불러오는 중 표시(`selectors.busy`, 기본 `[aria-busy=true]`)가 사라질 때까지 기다린 뒤 찍는다. 다 기다리지 못하고 찍은 캡처는 결과에 `settled: false`로 남는다.
- 결과 캐시: `design-shots`는 같은 작업 상태(HEAD와 커밋하지 않은 바뀜)에서 같은 대상, 폭, 역할을 이미 찍었으면 다시 찍지 않는다(`--no-cache`로 끈다).
- StrictMode 함정: 덮는 창의 포커스 복귀가 일부 창에서만 실패하면 개발 모드 StrictMode 때문일 수 있다. `behavior-audit --strict-off`(설정 `strictModeProbe`)로 이 브라우저에서만 StrictMode를 빼고 다시 잰다(rules/component-contract.md C3).
- 스크립트는 입력을 흉내 낸다. 실제 한글 입력기, 터치, 화면 읽기 프로그램은 따로 확인하고 보고에 구별해 적는다.
- Git Bash에서는 `/`로 시작하는 인자가 Windows 경로로 바뀐다. `MSYS_NO_PATHCONV=1`을 앞에 붙이고, 그때는 스크립트 경로도 `C:/...` 꼴로 준다. PowerShell에서는 그대로 돈다.

</details>

<details>
<summary><b>훅</b></summary>

| 훅 | 이벤트 | 하는 일 |
| --- | --- | --- |
| `hooks/prompt-language.mjs` | UserPromptSubmit, SubagentStart | 매 턴과 하위 에이전트 시작에 설정 언어로 쓰라는 한 줄을 넣는다(쓰기 전에 막는다) |
| `hooks/stop-language.mjs` | Stop, SubagentStop | 이번 턴에 사용자에게 쓴 모든 글 조각이 사용자 언어인지 비율로 잰다(지금은 한국어) |
| `hooks/stop-claims.mjs` | Stop, SubagentStop | 부르지 않은 스킬로 확인했다는 줄, 확인 도구를 쓰지 않은 턴의 확인 주장을 막는다 |
| `hooks/post-edit-screen.mjs` | PostToolUse(Edit, Write, MultiEdit) | 화면 파일을 고치면 세션에 적고, 처음 한 번 점검표와 전수 목록을 알린다 |
| `hooks/stop-checklist.mjs` | Stop | 화면 파일을 고친 세션이 `점검표:` 줄 없이 끝나면 막는다. 점검표 줄이 있어도 세션에서 화면 점검 스크립트(`hooks.screenCheckCommands`)를 한 번도 돌리지 않았으면 한 번 막는다. 항목이 `hooks.checklistInlineMax`(기본 4)를 넘으면 `.design-review/checklist.md`로 보내게 한 번 막는다 |

막을 때의 안내는 고칠 방법만 쓴다(P15). `stop_hook_active`이면 다시 막지 않는다.

</details>

<details>
<summary><b>설치 자세히 (1시간 안에)</b></summary>

프로젝트 루트를 `<프로젝트>`라고 한다. 하네스는 `<프로젝트>/design-harness/`에 둔다. 다른 이름을 쓰면 아래 경로와 훅 명령을 함께 바꾼다.

1. **하네스 복사(5분).** 이 저장소를 `<프로젝트>/design-harness/`로 복사하되(`git subtree`나 파일 복사) `node_modules`는 복사하지 않는다.
2. **의존성(5분).** 프로젝트의 프론트 `package.json`에 개발 의존성을 더한다: `@playwright/test`, `@axe-core/playwright`, `oxlint`. 이미 있으면 그 판을 쓴다. 브라우저가 없으면 `npx playwright install chromium`. 앱 쪽 시험과 상태 의존성(Vitest, Testing Library, MSW, 서버 상태 라이브러리, React Compiler 플러그인)은 9단계 템플릿이 정한다.
3. **에이전트, 훅, 스킬 복사(10분).** `design-harness/agents/*.md`를 `<프로젝트>/.claude/agents/`로, `design-harness/skills/harness-setup/`, `design-harness/skills/design-consult/`, `design-harness/skills/design-reference/`를 `<프로젝트>/.claude/skills/` 아래로 복사한다. `design-harness/templates/CLAUDE.harness.md`를 프로젝트 `CLAUDE.md`(또는 AGENTS.md)에 붙인다. `design-harness/hooks/settings.example.json`의 `hooks`를 `<프로젝트>/.claude/settings.json`에 합친다. 훅 시험: `cd design-harness && npm install && npm test`.
4. **설정(15분).** Claude Code에서 `harness-setup` 스킬을 부른다("하네스 설정"). 스킬은 프로젝트에서 찾을 수 있는 것을 먼저 찾는다. 그다음 제품, 디자인 시스템, 부품 형태, 지원 폭, 표기, 도구, 팀 합의, 모바일 범위, 프론트 구조(프레임워크, 상태 라이브러리, React Compiler, 번들 예산, 검색 노출)를 몇 개씩 묻는다. 답은 `scripts/setup-apply.mjs`가 `<프로젝트>/harness.config.json`과 규칙의 팀 합의 자리에 적는다. `setup.completed`를 남기므로 다음부터 다시 묻지 않는다. 스킬을 쓰지 않으면 `design-harness/harness.config.example.json`을 복사해 아래 "설정 키"의 값을 손으로 고친다. 처음에는 `devServer`, `persona`, `routes.list` 세 개, `selectors.main`만 맞춰도 스크립트가 돈다.
5. **린트(10분).** 설치 질문을 썼으면 스킬이 oxlint 설정 합치기와 첫 실행을 했으니 출력의 규칙별 위반 수와 `error`로 올린 규칙만 확인한다. 손으로 할 때는 프로젝트의 `.oxlintrc.json`에 `design-harness/lint/oxlintrc.example.json`의 `jsPlugins`, `settings`, `rules`를 합친다. 기존 위반이 많으면 규칙을 `"warn"`으로 시작하고, 고친 뒤 `"error"`로 올린다. 공용 장치 파일(겹침 부품, 덮는 창 훅, 모달)은 `lint.<규칙>.allow`에 넣는다.
6. **디자인 스킬(5분).** 위 "빠른 시작"의 플러그인 표와 [skills-map.md](skills-map.md) 10절대로 설치한다.
7. **점검표와 규칙(5분).** `design-harness/checklist/ui-checklist.md`를 프로젝트 문서 자리로 복사하고, 설정 `project.checklist`를 그 경로로 바꾼다. 팀 규칙과 어긋나는 하네스 규칙(팀 합의의 예로 적은 것: M2, L9, S8, W1의 표기, P8, P9, P10)을 팀 합의로 바꾼다.
8. **첫 실행(5분).** 목 서버를 띄우고 화면 하나로 돌린다.
   ```
   node design-harness/scripts/design-shots.mjs --route /
   node design-harness/scripts/behavior-audit.mjs --route '^/$'
   node design-harness/scripts/responsive-audit.mjs --route '^/$'
   node design-harness/scripts/slop-audit.mjs --route '^/$'
   ```
9. **프론트 설정(10분).** 설치 질문 8차의 답에 따라 `setup-apply`가 출력한 템플릿(`templates/frontend/vite` 또는 `next`, `state/<라이브러리>`, `test-utils`)을 프로젝트에 복사한다. 무엇을 어디에 복사하는지는 [templates/frontend/README.md](templates/frontend/README.md)에 있다. 새 프로젝트면 표본 앱(`examples/sample-app`)의 배치를 그대로 따른다. 검색 노출이 필요하면 [skills-map.md](skills-map.md) 11절(claude-seo 플러그인, 선택)을 읽는다.
10. **첫 주(화면보다 먼저).** [skills-map.md](skills-map.md) 3절의 순서(토큰 뽑기, 테마, 부품 명세, 모바일 구조 바꿈 표, 패턴, 시스템 점검)로 디자인 시스템과 공용 장치(rules/component-contract.md C1 표, 좁은 폭 훅, 시트, 아래 탭 줄)를 만든다. 휴대폰에서 쓰는 제품이면 구조 바꿈 표(3-3)를 화면보다 먼저 만든다. 설정의 `components`, `tokens`, `selectors`를 실제 부품에 맞춘다.

</details>

<details>
<summary><b>설정 키 (<code>harness.config.json</code> 한 파일)</b></summary>

| 키 | 뜻 | 쓰는 곳 |
| --- | --- | --- |
| `project.language` | 사용자 언어(`ko`). 훅 언어 검사와 브라우저 locale | 훅, 스크립트 |
| `project.screenGlobs`, `sharedComponentGlobs` | 화면 파일과 공용 부품 파일 glob | 훅 |
| `project.checklist`, `outDir` | 점검표 경로, 결과 폴더 | 훅, 스크립트 |
| `devServer` | 목 모드 개발 서버 주소, 띄우는 명령, 응답 확인 경로 | 스크립트 |
| `storybook` | Storybook 주소와 띄우는 명령 | design-shots |
| `persona` | 목 계정 전환 방법(`localStorage`, `query`, `cookie`, `none`), 키, 역할 목록 | 스크립트 |
| `routes` | 화면 경로 목록(`list`, 항목의 `source`는 그 경로를 여는 화면 파일 glob), 라우트 파일에서 뽑기(`fromFile`), 뺄 경로(`exclude`), 경로 변수 예시(`params`), 화면을 열기 전 준비 스크립트(항목의 `setup`: 자료를 만들고 열 주소를 돌려준다. 퍼즐 방, 결제 완료처럼 상태가 있어야 열리는 화면) | 스크립트, plan-checks, final-report |
| `selectors` | 업무 영역, 떠 있는 창, 트리거, 덮는 창, 덮개, 검색 칸, 칩, 카드, 짧은 값, 기간 달력 트리거, 개발 도구, 초기화 단추 이름, 불러오는 중 표시(`busy`), 주 단추(`primaryButton`) | 스크립트 |
| `sidePanel` | 보조 패널을 여닫는 단추 이름 | 스크립트 |
| `components` | 공용 부품 이름과 파일(겹침 부품, 덮는 창 훅, 모달, 칩, 그리드, 표, 날짜 칸) | 문서, 린트 allow를 정할 때 |
| `tokens` | 토큰 파일, 입력 기본 테두리 색, 열림과 포커스 테두리 색(계산된 rgb) | 린트, behavior-audit, slop-audit |
| `widths`, `shotWidths` | 확인할 폭 목록(이름, 폭, 높이, 보조 패널 열림, 터치 에뮬레이션 `touch`), 찍을 폭 | 스크립트 |
| `mobile` | 휴대폰에서 하는 일(`scope`), 구조를 잡는 때(`when`), 목록과 편집 그리드의 휴대폰 꼴(`list`, `grid`), 구조 바꿈 표 경로(`structureDoc`) | plan-checks, 에이전트 |
| `minTouchTarget` | 작은 누를 자리 기준 px | responsive-audit |
| `dateFormat` | 날짜 표기 꼴, 짧은 값 정규식 | 문서, 스크립트 |
| `safety` | 누르지 않을 단추, 창 여는 단추 후보, 내려받기 단추(정규식) | 스크립트 |
| `strictModeProbe` | StrictMode를 끌 때 바꿀 모듈 주소와 글(선택) | behavior-audit `--strict-off` |
| `frontend` | 프레임워크(`vite`, `next`), 검색 노출(`seo`), 서버 상태, 클라이언트 상태, 폼 라이브러리, React Compiler(`reactCompiler`: 비우면 package.json과 next.config로 판정), API 클라이언트 이름, 층(`layers`), 번들 예산(`bundleBudget`) | 린트, plan-checks, setup-apply, bundle-budget, 에이전트 |
| `states` | 데이터 상태 시나리오 파라미터와 목록 | design-shots, slop-audit |
| `slop` | 안티패턴 측정 기준값(글자 크기, 굵기, 모서리 가짓수, 그림자 요소 수, 카드 중첩, 색 막대 폭, 아이콘 비율, 가운데 정렬 수, 주 단추 수), 기준 화면 갤러리 | slop-audit, design-reviewer |
| `visualDiff` | 픽셀 차이 기준, 기준 캡처 폴더 | visual-diff |
| `seo` | title과 description 길이 범위 | seo-audit |
| `references.doc` | 정한 레퍼런스를 적는 프로젝트 문서(기본 `docs/references.md`, 링크만) | design-reference, design-reviewer |
| `lint.<규칙>` | 린트 규칙 옵션(`files`, `allow`, `hint`, 규칙별 값) | 린트 |
| `hooks` | 언어 비율, 확인 낱말, 확인 도구 이름, 점검표 표시, 답에 바로 적는 점검표 항목 수(`checklistInlineMax`), 화면 점검 명령, 확인을 따질 스킬 이름 | 훅 |
| `commands` | 린트, 타입 검사, 빌드, 시험 명령(plan-checks가 점검 명령에 쓴다) | plan-checks |
| `product`, `design`, `team` | 설치 질문의 답: 제품과 사용자, 부품 형태와 디자인 시스템 부품 폴더(`design.vendorGlobs`), 팀 합의(PR, 머지, 정본, 가정) | 에이전트가 읽는다 |
| `setup` | 설치 질문을 마친 날짜. 있으면 harness-setup이 다시 묻지 않는다 | harness-setup |

이 파일 밖(규칙 문서, 스크립트, 린트 코드)에는 프로젝트 값을 쓰지 않는다. 프로젝트 값이 필요해지면 설정 키를 더한다.

</details>

## 이 하네스를 고칠 때

- 규칙은 `rules/`가 정본이고 점검표, 에이전트 정의, 린트 메시지, 스킬 지도는 번호로 가리킨다. 규칙을 고치면 그 번호와 핵심 낱말로 저장소를 검색해 함께 고친다(P14). 같은 제목, 같은 번호, 같은 표 행이 두 번 나오면 `scripts/test/docs.test.mjs`가 실패한다.
- 새 린트 규칙은 `lint/design-harness-plugin.js`에 더하고, 걸리는 예와 통과하는 예를 `lint/test/rules.test.mjs`에 더한다. 메시지는 고칠 방법과 규칙 번호를 쓴다.
- 고친 결함에는 회귀 시험을 붙이고, 고친 코드를 되돌려 시험이 실패하는지 확인한다(T5).
- 문법 검사 `npm run check`, 시험 `npm test`.

# 디자인 스킬 지도

단계마다 부를 디자인 스킬과, 평가에서 칸을 나누는 법을 적는다. 스킬 본문은 이 저장소에 복사하지 않는다. 스킬은 Claude Code 플러그인으로 따로 설치하고(출처와 사용권이 플러그인마다 따로 있다), 하네스는 이름으로 부른다.

## 1. 원칙

- **만드는 스킬과 평가하는 스킬을 나눈다.** 구현자는 구현 단계 스킬을 짚으며 만들고 다듬는다. 점수는 따로 띄운 평가자(`agents/design-reviewer.md`)가 매긴다. 만드는 사람이 자기 결과를 채점하지 않는다.
- **한 문제는 한 칸에만 적는다.** 평가 칸마다 스킬 하나를 쓰고, 같은 문제가 두 칸에서 나오면 표의 위쪽 칸 하나에만 적는다. `visual-critique:critique-screen` 칸은 기계가 만든 티를 보지 않고, `impeccable:impeccable` 칸은 티만 본다.
- **스킬을 실제로 불렀을 때만 그 스킬로 봤다고 쓴다.** 부를 수 없었으면 "스킬 미호출(이유)"로 적고 그 칸 점수를 비운다(훅 `hooks/stop-claims.mjs`가 막는다).
- **칸마다 한 번만 부른다.** 같은 화면을 같은 칸에서 두 번 평가하지 않고, 바뀐 화면만 평가한다(docs/token-budget.md 2절).
- **스킬 제안보다 팀 규칙이 먼저다.** 제안이 팀 규칙, 이슈 결정, `rules/`와 부딪히면 프로젝트 쪽을 따르고 "채택 안 함(근거)"으로 적는다. 브랜드 색과 정해진 토큰을 바꾸라는 제안도 채택 안 함이다.

## 2. 꼭 고칠 것과 참고만 할 것

| 구분 | 기준 | Ready를 막는가 |
| --- | --- | --- |
| 꼭 고칠 것 | axe serious와 critical, 점검표 실패, 잘림과 넘침(`overflow.json`, `responsive.md`), 동작 점검 실패(`behavior.md`), 규칙 위반 티(S2 서브 텍스트, S3 장식 아이콘, S4 배지 앞 점), 린트 오류 | 막는다. 이 PR이 만든 위반만 센다 |
| 다시 보기 | critique 평균 4 미만, 2점 이하 항목 | 막지 않는다. 한 번 더 고치고 본다(언어 모델 점수는 흔들린다) |
| 참고 | 스킬의 나머지 제안, "고치면 좋은 것" | 막지 않는다. 따로 제안하거나 이슈로 남긴다 |

PR 전부터 있던 위반은 "기존 위반(이 PR 밖)"으로 따로 적고 판정에 넣지 않는다.

## 3. 새 고객사 첫날: 디자인 시스템 세우기 (순서대로)

화면보다 먼저 한다. 산출물은 프로젝트의 토큰 파일, 공용 부품, 부품 문서다. 각 단계의 결과를 `harness.config.json`(토큰 파일 경로, 부품 이름, 색)에 옮긴다.

| 순서 | 할 일 | 스킬 | 쓰임 |
| --- | --- | --- | --- |
| 1 | 고객사 시안, 기존 화면, 스타일시트에서 토큰 뽑기 | `design-systems:tokenize` | 구현 |
| 1-1 | 토큰 이름과 층(원시, 의미, 부품) 정하기 | `design-systems:design-token`, `design-systems:naming-convention` | 구현 |
| 1-2 | 색 단계와 의미 색, 대비 | `ui-design:color-palette`, `ui-design:color-system` | 구현 |
| 1-3 | 글자 단계와 간격 단계, 격자 | `ui-design:type-system`, `ui-design:typography-scale`, `ui-design:spacing-system`, `ui-design:layout-grid` | 구현 |
| 2 | 테마(밝음, 어두움, 고객사 브랜드) | `design-systems:theming-system`, `ui-design:dark-mode-design` | 구현 |
| 3 | 공용 부품 명세와 뼈대: 겹침 부품, 덮는 창, 입력, 칩, 그리드, 행 단추, 글자 단추, 알림 | `design-systems:component-spec`, `design-systems:create-component` | 구현 |
| 3-1 | 부품 상태와 전이(열림, 포커스, 비활성, 오류, 불러오는 중) | `interaction-design:map-states`, `interaction-design:state-machine` | 구현 |
| 3-2 | 아이콘과 움직임 규칙 | `design-systems:icon-system`, `design-systems:motion-system` | 구현 |
| 3-3 | 모바일 범위와 구조 바꿈 표(rules/mobile.md R1): 누가 어디서 휴대폰을 여는지 묻고, 데스크톱 패턴(내비, 여러 칸, 목록 표, 편집 그리드, 서랍, 창, 조회 줄, 도구 줄, 폼)마다 휴대폰 꼴을 정한다 | `impeccable:impeccable`(`shape`로 쓰임, `adapt`로 패턴별 꼴), `ui-design:responsive-design`, `interaction-design:navigation-patterns`, `ui-design:platform-conventions`, `interaction-design:fitts-law`, `interaction-design:gesture-patterns` | 구현 |
| 3-4 | 모바일 공용 장치: 좁은 폭 훅 하나(R2), 아래 탭 줄, 아래 시트와 전체 화면 시트(뒤로 가기 닫힘), 목록 카드 | `design-systems:component-spec`, `design-systems:create-component`, `interaction-design:map-states` | 구현 |
| 4 | 패턴: 조회 줄, 도구 줄, 목록과 상세, 신청과 승인, 빈 상태 | `design-systems:pattern-library` | 구현 |
| 4-1 | 부품과 패턴 문서 틀, 바꾸는 절차, 다국어 | `design-systems:documentation-template`, `design-systems:design-system-governance`, `design-systems:localization-design` | 구현 |
| 5 | 시스템 점검: 일관성, 빠진 것, 접근성 | `design-systems:audit-system` | 평가 |

5번은 만든 사람이 아닌 평가자가 돌린다. 첫날 산출물에 `rules/component-contract.md`의 C1 표와 공용 장치(겹침 부품, 덮는 창 닫힘 훅, 입력 공용 훅)를 넣는다.

3-3은 설치 질문에서 모바일 범위를 `none`(데스크톱 전용)으로 답했어도 건너뛰지 않는다. 그때는 "데스크톱 전용, 이유"를 구조 바꿈 표 자리에 적고 끝낸다. 범위가 있으면 3-3의 표를 화면보다 먼저 만들고 경로를 설정 `mobile.structureDoc`에 적는다. 화면을 다 만든 뒤 휴대폰을 덧대면 화면마다 따로 고치게 된다(rules/mobile.md R1의 "왜").

### 3-3을 돌리는 순서

1. `impeccable:impeccable` `shape`: 휴대폰으로 이 제품을 여는 사람, 장소, 하러 온 일(예: 이동 중 결재, 출근 기록, 조회만)을 묻는다. 답이 `mobile.scope`(none, view, approve, full)가 된다.
2. `impeccable:impeccable` `adapt`: 데스크톱 패턴 목록을 놓고 패턴마다 휴대폰 꼴을 정한다. 기본값은 rules/mobile.md R3~R6의 표다. 다르게 정한 것과 휴대폰에서 뺀 동작은 이유를 적는다.
3. `interaction-design:navigation-patterns`로 아래 탭 줄에 둘 3~5개를 역할별로 고른다. `interaction-design:fitts-law`로 주 동작 자리(엄지 영역, 아래 고정 줄)를 정한다.
4. `ui-design:platform-conventions`로 뒤로 가기, 시트, 안전 영역, 입력 확대를 iOS Safari와 Android Chrome 기준으로 대조한다.
5. 결과를 구조 바꿈 표(패턴, 데스크톱, 휴대폰, 뺀 동작, 이유)로 프로젝트 문서에 적는다. 첫 화면 하나를 그 표대로 만들어 휴대폰 폭 캡처로 본 뒤 표를 고친다.

## 4. 구현 (화면과 부품을 만들 때 짚는다)

구현자가 쓴다. 점수를 내지 않고, 보고에 어느 스킬로 무엇을 확인했는지 적는다.

| 짚을 것 | 스킬 | 언제 |
| --- | --- | --- |
| 반응형 배치 | `ui-design:responsive-design` | 화면 틀, 표 폭, 보조 패널 열림 |
| 격자와 열 | `ui-design:layout-grid` | 본문, 카드 배치 |
| 간격 | `ui-design:spacing-system` | 카드 여백, 컨트롤 간격(L7, L8) |
| 글자 | `ui-design:type-system`, `ui-design:typography-scale`, `ui-design:readable-measure` | 제목, 표, 긴 글 |
| 위계 | `ui-design:visual-hierarchy` | 한 화면의 주 동작과 보조 동작 |
| 색 | `ui-design:color-system` | 상태 색, 위험 동작(L10) |
| 차트 | `ui-design:data-visualization` | 현황 화면의 그래프 |
| 플랫폼 관례 | `ui-design:platform-conventions` | 브라우저와 운영체제 단축키, 모바일 화면 |
| 모바일 구조 | `impeccable:impeccable`(`adapt`), `ui-design:responsive-design` | 구조 바꿈 표에 없는 패턴을 만들 때. 표에 먼저 더하고 만든다(R1) |
| 터치 | `interaction-design:fitts-law`, `interaction-design:gesture-patterns` | 누를 자리, 아래 고정 줄, 밀기와 길게 누르기(R8) |
| 흐름과 상호작용 | `interaction-design:design-interaction` | 새 흐름 |
| 상태 | `interaction-design:map-states`, `interaction-design:state-machine` | 상태가 여럿인 부품 |
| 작은 상호작용 | `interaction-design:micro-interaction-spec`, `interaction-design:feedback-patterns` | 저장, 복사, 토스트 |
| 불러오기와 오류 | `interaction-design:loading-states`, `interaction-design:error-handling-ux`, `interaction-design:error-flow` | 조회 실패, 저장 실패 |
| 폼 | `interaction-design:form-design`, `interaction-design:design-form` | 신청 폼, 편집 창 |
| 내비와 검색 | `interaction-design:navigation-patterns`, `interaction-design:search-ux` | 메뉴, 탭, 검색 칸, 검색 후보 |
| 다듬기 | `impeccable:impeccable` | 구현 때는 다듬기에 쓴다(평가 때는 티만 본다) |

## 5. 셀프 점검 (구현자가 끝내기 전)

스킬로 점수를 매기지 않는다. 기계 검사와 점검표로 본다.

- 린트: `oxlint`(설정 `design/*` 규칙)
- 캡처와 측정: `scripts/design-shots.mjs`, `scripts/responsive-audit.mjs`, 떠 있는 창이나 덮는 창을 건드렸으면 `scripts/behavior-audit.mjs`
- 점검표: `checklist/ui-checklist.md`, 동작 항목은 직접 눌러 본다

## 6. 디자인 평가 (PR마다, 평가자가)

`agents/design-reviewer.md`가 칸마다 스킬 하나로 본다.

| 순서 | 칸 | 스킬 | 대상 |
| --- | --- | --- | --- |
| 1 | 시각 7항목(위계, 글자, 색, 구성, 정보 밀도, 어포던스, 일관성) | `visual-critique:critique-screen` | 모든 화면 PR |
| 2 | 기계가 만든 티 | `impeccable:impeccable` | 모든 화면 PR |
| 3 | 접근성 | `design-systems:accessibility-audit` | 모든 화면 PR(axe.json 근거) |
| 4 | 반응형과 잘림 | `ui-design:responsive-audit` | 배치를 건드린 PR |
| 4-1 | 모바일 구조와 플랫폼 관례 | `ui-design:platform-audit` | `mobile.scope`가 `none`이 아니고 화면을 건드린 PR. 휴대폰 폭 캡처와 구조 바꿈 표를 근거로 R3~R8을 본다 |
| 5 | 빠진 상태 | `interaction-design:map-states` | 상태가 여럿인 새 부품 |
| 6 | 되풀이 실수 | 점검표(스킬 아님) | diff가 닿은 항목 |

### 단일 항목 다시 보기

1번 칸에서 한 항목이 2점 이하이거나 평가가 흔들리면, 그 항목만 단일 스킬로 다시 본다. 단일 스킬 결과는 1번 칸의 그 줄을 바꾸고, 다른 칸에 더하지 않는다.

| 항목 | 스킬 |
| --- | --- |
| 어포던스 | `visual-critique:critique-affordance` |
| 색 | `visual-critique:critique-color` |
| 구성 | `visual-critique:critique-composition` |
| 정보 밀도 | `visual-critique:critique-information-density` |
| 글자 | `visual-critique:critique-typography` |
| 위계 | `visual-critique:critique-visual-hierarchy` |
| 일관성(브랜드) | `visual-critique:critique-brand-consistency` |

## 7. UX 평가 (흐름 단위, 선택)

PR 하나가 아니라 여러 화면에 걸친 흐름(신청에서 승인까지, 첫 사용)을 볼 때 쓴다. PR 평가 칸과 겹치지 않게 PR 평가와 따로 돌린다.

| 칸 | 스킬 | 쓰임 |
| --- | --- | --- |
| 흐름의 어포던스, 밀도, 위계 | `visual-critique:critique-ux` | 평가 |
| 휴리스틱 평가 | `prototyping-testing:heuristic-evaluation`, `prototyping-testing:evaluate` | 평가 |
| 오류 처리 | `interaction-design:error-handling-ux` | 평가 |

`visual-critique:critique-ux`는 흐름 단위에서만 쓴다. 같은 화면을 PR 평가의 `critique-screen`과 함께 매기지 않는다.

## 8. 반응형

| 할 일 | 스킬 또는 장치 | 쓰임 |
| --- | --- | --- |
| 폭마다 측정 | `scripts/responsive-audit.mjs`(문서 넘침, 잘린 글, 짧은 값 줄바꿈, 카드 어긋남, 작은 누를 자리) | 셀프 점검 |
| 판정 | `ui-design:responsive-audit`(측정 결과를 근거로) | 평가 |
| 고치기 | `ui-design:responsive-design`, `ui-design:layout-grid` | 구현 |
| 휴대폰 구조를 새로 잡거나 바꾸기 | `impeccable:impeccable`(`shape`, `adapt`), 3절 3-3 | 구현 |
| 휴대폰 구조 판정 | `ui-design:platform-audit`(4-1 칸) | 평가 |

휴대폰 폭은 터치 에뮬레이션으로 잰다(설정 `widths`의 `touch: true`, R9). 폭만 줄이는 것은 구조를 만들지 않는다. 휴대폰에서 구조가 바뀌어야 하는 곳(내비, 표, 서랍, 조회 줄)은 측정이 아니라 3-3의 표가 정한다.

## 9. 사용자 시험 계획 (선택)

| 할 일 | 스킬 | 쓰임 |
| --- | --- | --- |
| 시험 방법과 과제 | `prototyping-testing:test-plan` | 평가 준비 |
| 보조 기술 사용자 시험 | `prototyping-testing:accessibility-test-plan` | 평가 준비 |

## 10. 설치

스킬은 Claude Code 플러그인이다. 하네스는 스킬을 복사해 들고 있지 않고 출처 링크만 기억한다. 프로젝트를 여는 사람마다 아래 링크의 플러그인을 설치하고, 스킬이 바뀌면 이 표의 링크에서 새 판을 받는다.

| 플러그인 | 출처 | 라이선스 | 하네스에서 쓰는 곳 | 필수 |
| --- | --- | --- | --- | --- |
| designer-skills(design-systems, ui-design, interaction-design, visual-critique, prototyping-testing) | https://github.com/Owl-Listener/designer-skills | MIT | 첫날 디자인 시스템, 구현, 디자인 평가 | 예 |
| impeccable | https://github.com/pbakaus/impeccable | Apache-2.0 | AI 티 평가(anti-patterns.md), 모바일 구조(`shape`, `adapt`) | 예 |
| claude-seo | https://github.com/AgriciDaniel/claude-seo | MIT | 검색 노출(11절, `frontend.seo`일 때만) | 아니오 |
| taste-skill | https://github.com/Leonxlnx/taste-skill | MIT | 랜딩페이지와 회사 사이트(13절, `landing`을 정했을 때만) | 아니오 |

```
/plugin marketplace add owl-listener/designer-skills
/plugin install design-systems@designer-skills
/plugin install ui-design@designer-skills
/plugin install interaction-design@designer-skills
/plugin install visual-critique@designer-skills
/plugin install prototyping-testing@designer-skills

/plugin marketplace add pbakaus/impeccable
/plugin install impeccable@impeccable

# 검색 노출이 필요할 때만(11절의 주의를 먼저 읽는다)
/plugin marketplace add AgriciDaniel/claude-seo
/plugin install claude-seo@agricidaniel-claude-seo

# 랜딩페이지를 만들 때만(13절의 주의를 먼저 읽는다)
/plugin marketplace add Leonxlnx/taste-skill
/plugin install taste-skill@taste-skill
```

- 설치 뒤 Claude Code에서 스킬 목록에 `design-systems:tokenize` 같은 이름이 보이는지 확인한다.
- 플러그인을 바꾸거나 이름이 바뀌면 이 문서, `agents/design-reviewer.md`, `harness.config.json`의 `hooks.skills`를 함께 고친다(rules/workflow.md P14).

## 11. 검색 노출 플러그인 (선택, `frontend.seo`가 `true`일 때)

공개 페이지가 있어 검색 노출이 필요한 프로젝트(보통 Next.js)만 쓴다. 하네스의 검색 노출 규칙(`rules/seo.md` G)과 기계 검사(`scripts/seo-audit.mjs`)는 이 플러그인 없이 돈다. 플러그인은 메타 문구와 구조화 데이터를 만들 때 짚는 스킬이다.

- 플러그인: [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo)(MIT, 하위 스킬 29개). 하네스는 2026-12-01 판의 저장소 구조를 보고 아래 이름을 적었다. 이름이 바뀌면 이 절을 고친다(P14).
- 설치하기 전에:
  - 설치는 사용자가 승인한 뒤에만 한다. 먼저 skill-scout 같은 도구로 저장소의 훅과 설치 스크립트를 점검한다.
  - 이 플러그인은 Read, Write, Edit, Grep, Glob을 부를 때마다 Python 훅(`hooks/pretool-guard.py`)을 돌린다. 프로젝트를 여는 사람마다 Python이 있어야 하고, 모든 파일 도구 호출에 지연이 붙고, 하네스 훅과 함께 돈다. 이 비용이 맞지 않으면 설치하지 않고 G 규칙과 `seo-audit`만 쓴다.
  - 데이터 확장(DataForSEO, Ahrefs 등)은 바깥 서비스에 프로젝트 주소를 보낸다. 고객사 합의 없이 켜지 않는다.
- 설치 명령은 10절에 있다(`/plugin marketplace add AgriciDaniel/claude-seo`, `/plugin install claude-seo@agricidaniel-claude-seo`).
- 쓰는 하위 스킬:

  | 단계 | 스킬 | 쓰임 |
  | --- | --- | --- |
  | 구현 | `seo-page` | 경로별 title, description, Open Graph(G1, G2) |
  | 구현 | `seo-schema` | 화면 종류에 맞는 JSON-LD(G3) |
  | 구현 | `seo-sitemap` | `app/sitemap.ts`, `app/robots.ts`(G4) |
  | 구현 | `seo-hreflang` | 다국어일 때 |
  | 구현 | `seo-images` | 이미지 alt와 크기(F6) |
  | 평가(다른 사람이, P13) | `seo-technical`, `seo-audit` | 배포 전 점검 |

- 스킬이 만든 메타 문구도 W3(slop 문구)와 G2(한 곳에서 만들기)를 따른다. 스킬 제안이 팀 규칙과 부딪히면 팀 규칙을 따른다.

## 12. 레퍼런스 찾기 (skills/design-reference)

새 종류 화면을 만들기 전에 레퍼런스를 정한다. 사용자에게 있는지 묻고, 없으면 찾는 것을 도울지 묻는다. 찾을 때 쓰는 곳:

| 출처 | 잘 맞는 것 | 후보 목록 받기 |
| --- | --- | --- |
| [Landingfolio](https://www.landingfolio.com) | 웹 랜딩, 마케팅 화면, 헤더와 히어로 같은 컴포넌트, 업종별 첫인상 | `node design-harness/scripts/find-references.mjs --source landingfolio --category saas` 또는 `--component hero` |
| [What Was IT](https://wwit.design) | 국내 모바일 앱 화면 흐름(로그인, 홈, 결제, 계좌 등), 한국어 문구와 밀도 | `node design-harness/scripts/find-references.mjs --source wwit --tag finance` 또는 `--query 결제` |

- 업무 관리 화면(표, 조회 줄, 승인)은 두 출처 모두 직접 맞지 않는다. 같은 종류 화면과 디자인 시스템이 레퍼런스다.
- 저장소에는 링크만 둔다. 캡처는 판단에 필요할 때 저장소 밖 임시 폴더에서 보고 지운다(Landingfolio 이용 약관 4항은 복제와 재배포를 금지한다. What Was IT의 캡처 권리는 원래 서비스에 있다).
- 고른 레퍼런스는 브리프의 "레퍼런스" 칸과 설정 `references.doc`에 "가져올 것, 가져오지 않을 것"과 함께 적는다. design-reviewer가 이 칸을 보고 평가한다.

## 13. 랜딩페이지 (taste-skill, 선택)

마케팅 랜딩, 회사와 제품 소개 사이트, 가게와 서비스 홈페이지를 만들 때 쓴다. 업무 화면(표, 조회, 승인, 설정)에는 쓰지 않는다.

- 플러그인: [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill)(MIT). 스킬 이름은 `design-taste-frontend`다. 업종을 먼저 정하고, 한 화면에 한 구역, 실제 사진과 실제 제품 화면, 진입 움직임으로 페이지를 짠다. 셰이더 효과는 기술 업종에만 쓴다. 실제 Chrome으로 재는 검사기와 마감 관문(`gate.mjs`)도 있다.
- 하네스는 2026-12-02에 커밋 `952435f63acece7d2fcb4b4d3c1786c1c43603e0`(판 2.5.1)을 읽고 점검했다. 새 판을 받을 때는 그 사이의 바뀐 곳을 다시 점검한다(P14).
- 설치하기 전에 알 것:
  - 스킬을 부르면 frontmatter의 **Stop 훅**이 `gate.mjs`를 돌리고, 검사가 실패하면 끝내기를 막는다(최대 600초). 하네스의 stop-checklist 훅과 함께 돈다.
  - Node 22 이상과 시스템에 설치된 Chrome, Edge, Chromium 가운데 하나가 있어야 한다. Playwright의 브라우저와는 따로다.
  - 스크립트가 사진(Unsplash, Wikimedia Commons), 지도(OpenStreetMap Overpass), 아이콘을 내려받는다. 사진 출처 한 줄은 꼬리말에 남는다.
  - 참고 문서가 크다(references 22개, 약 440KB). 스킬 본문이 고르라는 파일만 읽는다.
  - 설치는 사용자가 승인한 뒤 사람이 한다. 설치 명령은 10절에 있다.
- 하네스와 함께 쓰는 법:
  - 설정 `landing.routes`(정규식)와 `landing.files`(glob)에 랜딩 경로와 파일을 적는다. 이 둘이 비어 있으면 taste-skill을 부르지 않는다.
  - 조정자는 랜딩 경로의 화면을 만들 때 구현자에게 `design-taste-frontend`를 쓰라고 브리프의 "짚을 구현 스킬"에 적는다. 레퍼런스(12절)는 그 전에 정한다.
  - 하네스 규칙과 부딪히는 항목(바탕 그라데이션과 효과, hover 들림과 확대, 카드 안 도식, 모서리와 그림자)은 랜딩에서 taste-skill을 따른다. 나머지는 하네스를 따른다. 표는 rules/anti-patterns.md "랜딩 예외"에 있다.
  - 한국어 문구는 W 규칙을 따른다(taste-skill의 문구 규칙은 영어 기준이다).

## 14. 전체 목록

| 플러그인 | 스킬 | 단계 | 쓰임 |
| --- | --- | --- | --- |
| design-systems | tokenize | 첫날 1 | 구현 |
| design-systems | design-token | 첫날 1-1 | 구현 |
| design-systems | naming-convention | 첫날 1-1 | 구현 |
| design-systems | theming-system | 첫날 2 | 구현 |
| design-systems | component-spec | 첫날 3, 3-4 | 구현 |
| design-systems | create-component | 첫날 3, 3-4 | 구현 |
| design-systems | icon-system | 첫날 3-2 | 구현 |
| design-systems | motion-system | 첫날 3-2 | 구현 |
| design-systems | pattern-library | 첫날 4 | 구현 |
| design-systems | documentation-template | 첫날 4-1 | 구현 |
| design-systems | design-system-governance | 첫날 4-1 | 구현 |
| design-systems | localization-design | 첫날 4-1 | 구현 |
| design-systems | audit-system | 첫날 5 | 평가 |
| design-systems | accessibility-audit | 디자인 평가 3 | 평가 |
| ui-design | color-palette | 첫날 1-2 | 구현 |
| ui-design | color-system | 첫날 1-2, 구현 | 구현 |
| ui-design | dark-mode-design | 첫날 2 | 구현 |
| ui-design | type-system | 첫날 1-3, 구현 | 구현 |
| ui-design | typography-scale | 첫날 1-3, 구현 | 구현 |
| ui-design | spacing-system | 첫날 1-3, 구현 | 구현 |
| ui-design | layout-grid | 첫날 1-3, 구현, 반응형 | 구현 |
| ui-design | responsive-design | 첫날 3-3, 구현, 반응형 | 구현 |
| ui-design | responsive-audit | 디자인 평가 4, 반응형 | 평가 |
| ui-design | visual-hierarchy | 구현 | 구현 |
| ui-design | platform-conventions | 첫날 3-3, 구현 | 구현 |
| ui-design | platform-audit | 디자인 평가 4-1 | 평가 |
| ui-design | readable-measure | 구현 | 구현 |
| ui-design | data-visualization | 구현 | 구현 |
| interaction-design | design-interaction | 구현 | 구현 |
| interaction-design | map-states | 첫날 3-1, 구현, 디자인 평가 5 | 구현과 평가(다른 사람이) |
| interaction-design | state-machine | 첫날 3-1, 구현 | 구현 |
| interaction-design | micro-interaction-spec | 구현 | 구현 |
| interaction-design | feedback-patterns | 구현 | 구현 |
| interaction-design | loading-states | 구현 | 구현 |
| interaction-design | error-handling-ux | 구현, UX 평가 | 구현과 평가(다른 사람이) |
| interaction-design | error-flow | 구현 | 구현 |
| interaction-design | form-design | 구현 | 구현 |
| interaction-design | design-form | 구현 | 구현 |
| interaction-design | navigation-patterns | 첫날 3-3, 구현 | 구현 |
| interaction-design | fitts-law | 첫날 3-3, 구현 | 구현 |
| interaction-design | gesture-patterns | 첫날 3-3, 구현 | 구현 |
| interaction-design | search-ux | 구현 | 구현 |
| visual-critique | critique-screen | 디자인 평가 1 | 평가 |
| visual-critique | critique-ux | UX 평가 | 평가 |
| visual-critique | critique-affordance | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-color | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-composition | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-information-density | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-typography | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-visual-hierarchy | 단일 항목 다시 보기 | 평가 |
| visual-critique | critique-brand-consistency | 단일 항목 다시 보기 | 평가 |
| prototyping-testing | heuristic-evaluation | UX 평가 | 평가 |
| prototyping-testing | evaluate | UX 평가 | 평가 |
| prototyping-testing | test-plan | 사용자 시험 계획 | 평가 준비 |
| prototyping-testing | accessibility-test-plan | 사용자 시험 계획 | 평가 준비 |
| impeccable | impeccable | 첫날 3-3(`shape`, `adapt`), 구현(다듬기, `adapt`), 디자인 평가 2(티만) | 구현과 평가(다른 사람이, 다른 칸) |
| taste-skill | design-taste-frontend | 구현(랜딩 경로만, 13절) | 구현 |

"구현과 평가(다른 사람이)"인 스킬은 구현자가 만들 때 짚고, 평가 칸은 평가자가 따로 부른다. 같은 사람이 두 역할을 하지 않는다.

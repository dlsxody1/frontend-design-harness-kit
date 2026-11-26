# 하네스 흐름

프롬프트 하나가 들어와서 결과물이 나오기까지 하네스가 거치는 단계를 적는다. 그림으로 보려면 [flow.html](flow.html)을 브라우저에서 연다(예시 프롬프트를 바꾸면 도는 단계가 바뀐다).

## 1. 전체 흐름

```mermaid
flowchart TD
    P["프롬프트<br/>예: 조회 조건이 있는 목록 화면과 상세 서랍을 만들어"] --> H0{"설정이 끝났나<br/>setup.completed"}
    H0 -- 아니오 --> S["harness-setup 스킬<br/>제품, 디자인 시스템, 부품 형태, 폭, 표기, 도구, 팀 합의를 묻는다"]
    S --> CFG[("harness.config.json<br/>rules의 팀 합의 줄")]
    CFG --> L
    H0 -- 예 --> L["prompt-language 훅<br/>매 턴 언어 안내 한 줄"]
    L --> C["조정자(opus)<br/>요청 목록 만들기"]
    C --> PC["plan-checks --files<br/>바뀔 범위로 수준과 점검을 고른다"]
    PC --> LV{"수준"}
    LV -- 문구만 --> W1["작업자(haiku)<br/>글만 고친다"]
    LV -- 화면 --> B["브리프<br/>모델, 고칠 파일, 규칙 번호"]
    LV -- 공용 부품 --> INV["researcher(sonnet)<br/>같은 종류 전수 목록"]
    INV --> B
    B --> IMP["작업자<br/>ui-implementer(haiku) 또는 implementer(sonnet)<br/>공용 부품과 같은 종류 화면을 따라 만든다"]
    IMP --> PE["post-edit-screen 훅<br/>점검표와 전수 목록 알림"]
    PE --> MC["기계 검사(test-runner, haiku)<br/>린트, 타입 검사, design-shots, behavior-audit, responsive-audit"]
    W1 --> LINT["린트만"]
    MC --> EV["평가(만든 쪽과 다른 에이전트)<br/>design-reviewer: critique-screen, impeccable(AI 티), 접근성<br/>code-reviewer(opus): 요청 밖, 전수 누락"]
    EV -- 꼭 고칠 것 --> IMP
    EV -- 통과 --> STOP["끝내기 훅<br/>stop-language, stop-claims, stop-checklist"]
    LINT --> STOP
    STOP --> FR["final-report<br/>전후 캡처, 점수, 확인하지 못한 것, 남은 판단"]
    FR --> OUT["결과물<br/>코드 diff, PR 본문, 마지막 확인 페이지(Artifact)"]
```

## 2. 단계별로 하는 일

| 단계 | 장치 | 하는 일 | 나오는 것 |
| --- | --- | --- | --- |
| 설치 질문 | `skills/harness-setup`, `scripts/setup-apply.mjs` | 처음 한 번 사용자에게 묻고 설정과 팀 합의를 적는다 | `harness.config.json`, 규칙의 `- 이 팀의 합의:` 줄 |
| 언어 | `hooks/prompt-language.mjs` | 매 턴과 하위 에이전트 시작에 언어 안내를 넣는다 | 대화 문맥 한 줄 |
| 요청 목록 | `agents/coordinator.md` | 요청을 번호 목록으로 옮긴다 | 요청 목록 |
| 점검 계획 | `scripts/plan-checks.mjs` | 바뀔(바뀐) 파일로 수준을 정하고 점검과 규칙 번호를 고른다 | 점검 목록, 브리프에 넣을 규칙, 뺄 규칙 |
| 전수 목록 | `agents/researcher.md` | 공용 부품을 바꿀 때 같은 종류를 모두 찾는다 | 가족, 검색어, 파일:행 |
| 브리프 | `templates/brief.md` | 작업자와 모델, 고칠 파일, 점검, 규칙 번호를 적는다 | 브리프 |
| 만들기 | `agents/ui-implementer.md`, `agents/implementer.md`, `skills-map.md` 4절 | 공용 부품과 같은 종류 화면을 따라 만든다 | 코드 |
| 고칠 때 알림 | `hooks/post-edit-screen.mjs` | 화면 파일을 고치면 점검표와 전수 목록을 알린다 | 문맥 한 줄 |
| 기계 검사 | `lint/`, `scripts/design-shots.mjs`, `behavior-audit.mjs`, `responsive-audit.mjs` | 금지 패턴, 접근성, 넘침, 닫힘과 포커스, 폭마다 잘림 | 위반 목록, 캡처, `behavior.md`, `responsive.md` |
| 평가 | `agents/design-reviewer.md`, `agents/code-reviewer.md` | 칸마다 스킬 하나로 점수와 꼭 고칠 것, diff로 요청 밖과 전수 누락 | 점수표, 지적 목록 |
| 끝내기 | `hooks/stop-language.mjs`, `stop-claims.mjs`, `stop-checklist.mjs` | 다른 언어, 하지 않은 확인 주장, 점검표 줄 없음을 막는다 | 막을 때 고칠 방법 |
| 마지막 확인 | `scripts/final-report.mjs`, `templates/final-report.html` | 화면별 변경, 전후 캡처, 점수, 못 본 것, 남은 판단을 한 장으로 | HTML 한 장(Artifact로 보인다) |

## 3. 예시 프롬프트마다 다른 길

`plan-checks`가 정한 수준에 따라 도는 단계가 다르다. "돈다"는 그 단계가 실제로 돈다는 뜻이고, "안 돈다"는 계획에서 빠진다는 뜻이다.

| 단계 | 조회 조건이 있는 목록 화면과 상세 서랍을 만들어 | 버튼 글자 하나 바꿔 | 모든 드롭다운이 Esc로 닫히게 고쳐 |
| --- | --- | --- | --- |
| 수준 | 화면 | 문구만 | 공용 부품 |
| 작업자 | ui-implementer(haiku). 같은 종류 목록 화면과 서랍 부품이 있다 | ui-implementer(haiku) | implementer(sonnet). 공용 닫힘 장치를 고친다 |
| 전수 목록 | 안 돈다 | 안 돈다 | 돈다: 떠 있는 창 가족 전체 |
| 린트 | 돈다(바뀐 파일) | 돈다(바뀐 파일만) | 돈다 |
| 타입 검사 | 돈다 | 안 돈다 | 돈다, 시험도 |
| 캡처와 axe | 새 화면만 | 안 돈다 | 그 부품을 쓰는 화면 |
| 동작 점검 | 새 화면(칩, 서랍, 검색 칸) | 안 돈다 | 모든 화면 |
| 반응형 점검 | 새 화면 | 안 돈다 | 쓰는 화면 |
| 디자인 평가 | 새 화면 하나 | 안 돈다 | 대표 화면 하나 |
| 코드 리뷰 | 안 돈다 | 안 돈다 | 돈다(opus) |
| 끝내기 훅 | 돈다: 점검표 줄 필요 | 돈다: 점검표 줄은 문구 항목(W)만 | 돈다: 점검표 줄 필요 |
| 마지막 확인 페이지 | 전후 캡처 하나, 점수 | 안 돈다: 보고 한 줄로 끝낸다 | 화면별 동작 점검 결과, 리뷰 지적 |

### 예 1. 목록 화면과 상세 서랍 (화면)

```mermaid
flowchart LR
    A["plan-checks: 화면"] --> B["ui-implementer(haiku)<br/>도서 목록을 따라 LoansPage"] --> C["린트, 타입 검사"] --> D["design-shots /loans<br/>behavior-audit /loans<br/>responsive-audit /loans"] --> E["design-reviewer<br/>/loans만"] --> F["final-report"]
```

### 예 2. 버튼 글자 하나 (문구만)

```mermaid
flowchart LR
    A["plan-checks: 문구만"] --> B["글 고침"] --> C["린트(바뀐 파일)"] --> D["끝내기 훅<br/>점검표 줄은 W 항목만"]
```

### 예 3. 드롭다운 닫힘 (공용 부품)

```mermaid
flowchart LR
    A["plan-checks: 공용 부품"] --> R["researcher<br/>떠 있는 창 전수 목록"] --> B["implementer(sonnet)<br/>Overlay와 닫힘 훅"] --> C["린트, 타입 검사, 시험"] --> D["behavior-audit<br/>모든 화면"] --> E["code-reviewer(opus)<br/>전수 누락"] --> F["final-report"]
```

## 4. 결과물

- 코드: 바뀐 파일과 diff. 요청 목록과 대조한 "요청 밖 변경" 칸이 붙는다.
- PR 본문: `templates/pr-body.md`(전수 목록, 검증 원문, 확인하지 못한 것, 디자인 평가 표).
- 마지막 확인 페이지: `scripts/final-report.mjs`가 만든 HTML 한 장. 조정자가 Artifact 도구로 사용자에게 보인다.

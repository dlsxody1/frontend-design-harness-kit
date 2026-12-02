<!-- 프로젝트 CLAUDE.md(또는 AGENTS.md)에 붙이는 조각. 하네스를 design-harness/에 깔았다고 본다. 다른 자리면 경로를 함께 바꾼다. -->

## 화면 작업 하네스

화면, 공용 부품, 디자인 토큰을 만들거나 고칠 때 아래 순서를 따른다. 규칙의 정본은 `design-harness/rules/`이고, 이 조각은 순서만 적는다.

1. **점검 계획.** `node design-harness/scripts/plan-checks.mjs`로 바뀐 범위에 맞는 점검 목록을 받는다. 작업 전에는 `--files <고칠 파일>`로 미리 본다. 목록에 없는 점검은 돌리지 않는다(docs/token-budget.md).
2. **읽기.** `design-harness/checklist/ui-checklist.md`와, 점검 계획이 가리킨 `rules/` 번호의 본문을 읽는다. 공용 부품(`harness.config.json`의 `components`)을 먼저 찾아 쓰고, 같은 일을 화면에서 다시 짜지 않는다. 코드 파일을 만들면 `rules/architecture.md`, `performance.md`, `testing.md`와 `harness.config.json`의 `frontend`도 읽는다. 화면의 모양은 디자인 결정 문서(`design.decisionsDoc`)를 먼저 따르고, 정하지 않은 것은 `rules/anti-patterns.md`의 대체표 오른쪽 칸을 쓴다.
3. **디자인 방향.** 디자인 결정 문서(`harness.config.json`의 `design.decisionsDoc`)가 없거나 사용자가 디자인을 바꾸고 싶어 하면 `design-consult` 스킬로 정한다. 제품 맥락을 먼저 묻고, 선택지마다 원리와 맞는 상황을 설명해 사용자가 고르게 한다. 하네스가 기본으로 막는 모양도 사용자가 원하면 상담해서 바꾼다(원리 고정 항목은 빼고).
4. **레퍼런스.** 새 종류 화면이나 큰 화면 변경이면 `design-reference` 스킬로 레퍼런스를 정한다. 사용자에게 있는지 묻고, 없으면 찾는 것을 도울지 묻는다(Landingfolio, What Was IT). 저장소에는 링크만 남긴다.
5. **만들기.** `design-harness/skills-map.md` 4절의 구현 스킬을 짚으며 만든다. 같은 종류 화면이 있으면 그 화면과 같은 구성(조회 줄, 표, 서랍이나 창)으로 만든다.
   - 코드는 순수 함수와 시험, api와 목 핸들러, 훅과 시험, 상수, 그리기만 하는 화면과 시험 순서로 놓는다. 화면 파일에서 불러오기와 계산을 하지 않고, 서버 상태를 복사하지 않고, 파생 값을 상태로 두지 않는다.
   - 휴대폰에서 쓰는 제품(`harness.config.json`의 `mobile.scope`가 `none`이 아님)이면 넓은 화면과 휴대폰 화면을 함께 만든다. 휴대폰 꼴은 구조 바꿈 표(`mobile.structureDoc`)를 따르고, 표에 없는 패턴이면 `impeccable:impeccable` `adapt`로 꼴을 정해 표에 먼저 더한다(`rules/mobile.md`). 넓은 화면을 다 만든 뒤 휴대폰을 덧대지 않는다.
6. **기계 검사.** 린트(`npx oxlint`), 타입 검사와 빌드, 시험(`vitest run`), 점검 계획의 스크립트(`design-shots`, `behavior-audit`, `responsive-audit`, `slop-audit`, `visual-diff`, `bundle-budget`, 검색 노출이면 `seo-audit`)를 실제로 돌린다.
7. **평가.** 화면을 바꿨으면 `design-reviewer` 에이전트를 따로 띄워 캡처와 측정 결과를 평가받고, 꼭 고칠 것을 고친다. 자기 결과를 스스로 채점하지 않는다.
8. **보고.** 끝에 `점검표:` 한 줄과 확인하지 못한 것을 적는다. 항목이 넷을 넘으면 항목별 대조는 `.design-review/checklist.md`(설정 `project.outDir`)에 적고, 답에는 `점검표: .design-review/checklist.md (통과 9, 고침 2, 못 봄 1: M9)`처럼 파일과 개수만 적는다. 답을 점검표로 채우지 않는다. 여러 작업자가 나눠 했으면 조정자가 `scripts/final-report.mjs`로 마지막 확인 페이지를 만든다(agents/coordinator.md).

여러 조각으로 나눌 때는 `agents/coordinator.md`와 `docs/model-routing.md`를 따른다.

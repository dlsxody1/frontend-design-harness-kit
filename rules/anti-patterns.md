# 디자인 안티패턴 (X)

언어 모델이 따로 지시받지 않으면 내놓는 기본값, 곧 "AI가 만든 티"가 나는 모양의 정본 목록이다. 지적 기록에서 나온 S2, S3, S4, S6과 달리, 이 목록은 지적받기 전에 막으려고 둔다. 그래서 금지만 적지 않고 **기본값 대신 쓸 것**을 함께 적는다. 에이전트는 기본값을 고르려는 순간 이 표의 오른쪽 칸을 쓴다.

이 목록은 네 겹으로 막는다.

1. 문서: 아래 대체표. 구현 브리프와 `design-reviewer`가 번호로 가리킨다.
2. 코드: 린트 `design/no-slop-pattern`, `design/no-off-token-class`, `design/no-slop-copy`, `design/no-placeholder-asset`, 기존 `design/no-hardcoded-style`, `design/no-dashed-border`, `design/no-dot-before-badge`.
3. 실제 화면: `scripts/slop-audit.mjs`가 계산된 스타일을 잰다. 클래스 문자열만 보는 린트가 놓치는 CSS 파일, 변수에 담은 클래스, 라이브러리 기본 스타일을 잡는다.
4. 평가자: `design-reviewer`의 "티 없음" 칸. 정답 라벨을 단 캡처 묶음(`examples/calibration/`)으로 평가자가 맞히는지 잰다.

이 표는 **기본값**이다. 사용자가 아무것도 정하지 않았을 때 AI 티로 흘러가지 않게 막는다. 디자인은 사용자의 제품에 맞아야 하므로, 아래 "바꿀 수 있는 것"은 사용자와 상담해 바꿀 수 있다(skills/design-consult). 바꿀 때는 원리와 대가를 한 번 설명하고, 고른 것과 이유를 결정 문서(설정 `design.decisionsDoc`)에 남기고, 설정과 기계 검사를 함께 바꾼다. 조용히 예외를 두지 않는다.

## 바꾸지 않는 것 (원리 고정)

사용자를 속이지 않고 누구나 쓸 수 있게 하는 기준이다. 사용자가 원해도 바꾸지 않고, 원하는 느낌을 지키는 다른 방법을 제안한다.

- X12 가짜 자료, X16 없는 화면으로 가는 링크, X17 가짜 완료, X18 한 화면에 주 단추 여럿
- 글자와 바탕의 대비(S1, axe), 이름 없는 단추, 키보드로 닿지 않는 동작

## 상담으로 바꿀 수 있는 것 (취향과 상황)

| 번호 | 상담 항목(design-consult) | 바꾸면 달라지는 검사 |
| --- | --- | --- |
| X1의 바탕 그라데이션 | 바탕(`background`) | 린트 `no-slop-pattern`의 gradient, slop-audit relax. 그라데이션 글자(`bg-clip-text`)는 읽기를 해쳐 계속 막는다 |
| X3, X4 | 모서리(`corners`), 깊이(`depth`) | 린트 `no-off-token-class`의 `maxRadius`, `allowShadowFiles`, slop의 `maxRadii`, `maxShadowed`, `maxCardDepth` |
| X7의 아이콘 수 | 아이콘(`icons`) | slop의 `maxIconLabelRatio`. 이모지 아이콘은 그대로 막는다 |
| X9 | 움직임(`motion`) | 린트 `no-slop-pattern`의 hoverTransform, slop-audit relax |
| X10 | 색은 토큰에 넣는다 | 브랜드 색을 토큰 파일에 더하면 토큰 밖 색이 아니다 |
| X11 | 밀도(`density`), 글자 체계 | 설정 `design.density`, 토큰의 글자 단계 |
| X2, X5, X6, X8, X13, X14, X15 | 상담에서 사용자가 원하면 | 그 항목의 린트 `patterns`나 slop 기준을 끄고 결정 문서에 이유를 적는다 |

랜딩 경로는 아래 "랜딩 예외"가 먼저 적용된다.

## 대체표

| 번호 | 기본값(쓰지 않는다) | 대신 쓸 것 | 잡는 장치 |
| --- | --- | --- | --- |
| X1 | 그라데이션 글자(`bg-clip-text`), 보라와 파랑 그라데이션 배경, 그라데이션 단추 | 토큰의 단색. 강조는 굵기와 크기, 주색 하나 | 린트 no-slop-pattern, slop-audit `gradient`, `clipText` |
| X2 | 유리 효과(`backdrop-blur`, 반투명 흰 카드) | 불투명한 면 토큰(`surface`, `canvas`). 덮개는 C3의 어두운 바깥 | 린트 no-slop-pattern, slop-audit `backdrop` |
| X3 | 모든 묶음을 카드로 감싸기, 카드 안에 카드 | 구분선과 여백으로 묶기(같은 면 안에서). 카드는 표 카드처럼 따로 스크롤하거나 따로 다루는 단위에만 | slop-audit `cardDepth`, 평가자 |
| X4 | 어디나 큰 모서리(`rounded-2xl`)와 그림자(`shadow-lg`) | 토큰의 모서리 2~3단계. 그림자는 떠 있는 창과 덮는 창에만(`--shadow-float`) | 린트 no-off-token-class, slop-audit `radii`, `shadowed` |
| X5 | 왼쪽 굵은 색 막대 카드(`border-l-4`) | 상태는 배지 글자와 색, 알림은 L9 팀 합의 부품 하나 | 린트 no-slop-pattern, slop-audit `accentBorder` |
| X6 | 화면 맨 위 숫자 카드 네 장 줄, 근거 없는 추세 칩("+12.5% ↑") | 그 화면의 일에 쓰는 숫자만, 표 아래 건수나 조회 줄 요약으로. 추세는 비교 기간과 출처가 있을 때만 | 평가자(impeccable), 점검표 |
| X7 | 제목과 단추마다 아이콘, 이모지 아이콘(🚀 ✨ 👋 ✅) | 아이콘은 S3 질문("없으면 뜻이 사라지는가")을 통과한 것만, 아이콘 체계 하나(`design-systems:icon-system`) | 린트 no-slop-pattern(이모지), slop-audit `emoji`, `iconLabels` |
| X8 | 작은 대문자 머리말(`uppercase tracking-wider text-xs`), 영어 머리말 | 한국어 제목 하나. 묶음 이름이 필요하면 본문 굵기 제목 | 린트 no-slop-pattern, slop-audit `uppercaseLabel` |
| X9 | 장식 움직임(`hover:scale-105`, 카드 들림, `transition-all`, 반짝임, 숫자 굴리기) | 상태 변화만 짧게(색과 투명도, 150ms 안팎). `prefers-reduced-motion`이면 끈다 | 린트 no-slop-pattern, slop-audit `hoverTransform` |
| X10 | Tailwind 기본 팔레트(`bg-blue-500`, `text-gray-500`, `indigo`), 단계 밖 간격(`gap-7`, `py-24`) | 토큰 이름만(S9, S10) | 린트 no-off-token-class, no-hardcoded-style, slop-audit `offTokenColors` |
| X11 | 글자 크기와 굵기 남발, 모든 것을 가운데 정렬, 업무 화면의 넓은 여백 | 글자 체계의 단계만(`ui-design:type-system`), 왼쪽 정렬, 업무 화면은 밀도 있게(L3, L6) | slop-audit `fontSizes`, `fontWeights`, `centered` |
| X12 | 빈 플레이스홀더(lorem, 무작위 사진 주소, 아무렇게나 만든 아바타, "홍길동", "user@example.com") | 프로젝트 목 데이터(그럴듯한 한국어 이름, 실제 꼴의 번호와 날짜). 사진이 없으면 머리글자 원 | 린트 no-placeholder-asset, no-slop-copy |
| X13 | 틀에 박힌 빈 화면("아직 데이터가 없어요. 지금 시작해 보세요!" + 큰 삽화) | 무엇이 비었는지와 다음 동작 하나(거른 결과면 [초기화], 처음이면 [추가]). 삽화는 쓰지 않는다 | 린트 no-slop-copy, design-shots `--states` 캡처, 평가자 |
| X14 | slop 문구("성공적으로 저장되었습니다!", 느낌표, "~해 보세요!", "Oops", "환영합니다") | W3 | 린트 no-slop-copy |
| X15 | 서브 텍스트, 배지 앞 점, 점선 테두리 | S2, S4, S6 | 기존 장치 |
| X16 | 없는 화면으로 가는 단추와 링크(그럴듯한 경로 `/books/new`를 지어 붙임), 메뉴에서 갈 수 없는 화면 | 경로 목록(라우터 정의)에 있는 곳으로만 잇는다. 갈 곳이 아직 없으면 단추를 두지 않고 보고의 "남은 일"에 적는다 | 리뷰(경로 목록과 대조), 평가자 |
| X17 | 저장하지 않았는데 "저장했습니다"를 보이기(화면 상태만 바꾸고 새로 고치면 사라짐) | 실제로 저장하는 곳(서버, 저장소)이 있을 때만 성공 알림. 화면 상태뿐이면 그렇게 말하거나 요청의 범위를 보고에 적는다 | 리뷰, 평가자 |
| X18 | 한 화면이나 한 목록에 주 단추(primary)가 여럿 | 한 화면의 주 동작 하나만 주 단추. 단계 목록이면 지금 할 단계 하나만 | slop-audit `primaryButtons`(설정 `selectors.primaryButton`), 평가자 |

## 랜딩 예외 (taste-skill)

이 표는 업무 화면 기준이다. 마케팅 랜딩과 회사 사이트(설정 `landing.routes`의 경로, `landing.files`의 파일)는 외부 스킬 taste-skill(skills-map.md 13절)로 만들고, 아래 항목만 그 스킬의 규칙을 따른다. 나머지 X 항목은 랜딩에서도 그대로다.

| 랜딩에서 taste-skill을 따르는 것 | 하네스에서 막던 것 | 장치에서 바뀌는 것 |
| --- | --- | --- |
| 기술 업종 페이지의 결 있는 방사형 바탕과 셰이더 효과, 사진 위 바탕 | X1의 그라데이션 배경, X2 유리 효과 | 린트 `no-slop-pattern`의 gradient, backdrop을 끈다. slop-audit은 참고로만 적는다 |
| 링크 카드 2px 들림, 사진 1.02~1.03 확대, 진입 움직임 한 번 | X9 장식 움직임 | 린트의 hoverTransform, transitionAll을 끈다. slop-audit은 참고로만 적는다 |
| 기능 카드 안 작은 도식, 큰 모서리와 그림자 | X3, X4 | 린트 `no-off-token-class`의 모서리와 그림자를 끈다. slop-audit의 카드 깊이, 그림자, 모서리 수는 참고로만 적는다 |

- 랜딩에서도 실패인 것: 그라데이션 글자(X1의 `bg-clip-text`), 이모지(X7), 작은 대문자 머리말(X8), 기본 팔레트와 토큰 밖 색(X10), 가짜 자료(X12), slop 문구(X14), 없는 화면으로 가는 링크(X16), 주 단추 여럿(X18).
- 한국어 문구는 taste-skill의 문구 규칙(영어 기준) 대신 W 규칙을 따르고, 밖에 보일 문구는 윤문을 거친다.
- taste-skill의 마감 관문(`gate.mjs`)과 하네스 점검(`slop-audit`, `responsive-audit`, `behavior-audit`, axe)을 함께 돌린다. 두 결과가 다르면 이 절의 표가 정한 쪽을 따른다.

## 판정

- `slop-audit`의 실패와 린트 위반은 `design-reviewer`의 "꼭 고침"이다(diff가 닿은 곳에서 나온 것만).
- X3, X6, X11, X13처럼 수로 끝까지 가를 수 없는 항목은 평가자가 본다. 평가자는 이 표의 번호를 근거로 적는다.
- 기준 화면 갤러리(설정 `slop.gallery`, 기본 표본 앱의 도서 화면 캡처)를 구현 브리프와 평가자에게 함께 준다. 금지만이 아니라 따라 할 예가 있어야 기본값으로 돌아가지 않는다.

## 근거 강도

관례. 하네스 실험(docs/results.md)에서 하네스 없이 만든 쪽의 AI 티 점수가 더 높았고, 디자인 담당은 서브 텍스트(S2)를 "기계가 만든 화면의 대표 징후"로 봤다. 나머지 항목은 널리 알려진 AI 생성 화면의 징후에서 모았다. 새 프로젝트에서 지적이 나오면 해당 번호에 횟수를 더한다.

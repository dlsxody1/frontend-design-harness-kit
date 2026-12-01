# 폴더 구조와 층 (React, Vite)

규칙의 정본은 `design-harness/rules/architecture.md` A1이다. 이 문서는 프로젝트에 맞춘 자리만 적는다. 기준 구현은 하네스의 `examples/sample-app/src/`다.

```
src/
  domain/            타입과 여러 기능이 쓰는 순수 함수(React 금지)            domain
  constants/         여러 기능이 쓰는 상수(API 경로 등)                          domain
  lib/               날짜 표기 같은 순수 도구(React 금지)                       domain
  api/               서버 계약: client.ts(요청 공통), <자원>.ts(요청과 변환)     api
  hooks/             여러 기능이 쓰는 훅(주소 구독 등)                           state
  stores/            전역 UI 상태(클라이언트 상태 라이브러리를 쓸 때)            state
  features/<기능>/
    constants.ts     라벨, 톤, 선택지, 주소 파라미터 이름, staleTime            domain
    filter.ts 등     그 기능의 순수 함수 + 옆에 *.test.ts                      domain
    queries.ts       쿼리 키 팩토리와 쿼리 훅                                  state
    use<이름>.ts     그 기능의 상태 훅 + 옆에 *.test.tsx                        state
    columns.tsx 등   그 기능의 그리기 조각(열 정의는 컴포넌트 밖 상수)          ui
  components/common/ 공용 부품                                                ui
  components/        앱 틀(Layout)                                             ui
  pages/             화면: 훅을 부르고 그리기만 + 옆에 *.test.tsx                ui
  app/               공급자, queryClient                                        ui
  mocks/             목 서버(handlers.ts 한 벌, browser.ts, node.ts, scenario.ts)
  test/              시험 준비와 도우미
```

- 가져오기 방향: ui → state → api → domain. 화면은 api를 직접 가져오지 않는다(린트 `design/layer-imports`).
- 새 화면을 만드는 순서: 순수 함수와 시험 → api와 목 핸들러 → 쿼리 훅과 상태 훅, 시험 → 화면과 화면 시험.
- 조회 조건(거르기, 쪽, 정렬)은 주소의 검색 파라미터에 둔다(A5).

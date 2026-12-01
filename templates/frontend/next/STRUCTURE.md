# 폴더 구조와 층 (Next.js App Router)

규칙의 정본은 `design-harness/rules/architecture.md`(A1, A7), `performance.md`(F5), `seo.md`(G)다.

```
src/
  app/                 경로. page.tsx, layout.tsx는 서버 컴포넌트('use client' 금지)        ui
    sitemap.ts         sitemap(G4)
    robots.ts          robots(G4)
  domain/, lib/        타입, 순수 함수, lib/seo.ts(메타 만드는 함수, G2)                      domain
  constants/           상수                                                                  domain
  server/              서버 전용(DB, 비밀, 서버에서 부르는 API). 첫 줄 import 'server-only'    api
  api/                 클라이언트에서 부르는 API(라우트 핸들러 호출)                           api
  features/<기능>/
    constants.ts, *.ts 순수 함수와 상수                                                     domain
    api.ts             서버 컴포넌트가 부르는 데이터 함수(server/를 부른다)                   api
    queries.ts         클라이언트 쪽 서버 상태(화면 안에서 다시 부르거나 바꿀 때만)           state
    use<이름>.ts       클라이언트 상태 훅                                                     state
    *.tsx              그리기. 상호작용이 있는 잎만 'use client'                              ui
  components/common/   공용 부품. 상호작용 부품만 'use client'                                ui
```

## 서버 컴포넌트와 클라이언트 컴포넌트

- 첫 화면 데이터는 서버 컴포넌트(`page.tsx`)에서 `features/<기능>/api.ts`로 불러와 props로 넘긴다.
- `'use client'`는 상태와 이벤트가 필요한 잎 컴포넌트에만 붙인다. 위에 붙이면 아래 트리 전체가 클라이언트 번들로 간다(린트 `design/client-boundary`).
- 서버 전용 모듈은 첫 줄에 `import 'server-only'`. 클라이언트 파일이 가져오면 빌드가 실패한다.

## 캐시 기준 (F5)

서버 `fetch`마다 캐시 방식을 적는다. 기본값에 기대지 않는다(판마다 기본이 바뀌었다).

| 자료 | 방식 | 예 |
| --- | --- | --- |
| 거의 안 바뀜(코드 표, 설정) | `next: { revalidate: 3600, tags: ['codes'] }` | 한 시간마다 다시 만든다 |
| 목록 | `next: { revalidate: 60, tags: ['orders'] }` | 바꾸기 뒤 `revalidateTag('orders')` |
| 사용자마다 다름, 바로 반영 | `cache: 'no-store'` | 내 정보, 권한 |

- 바꾸기(Server Action, 라우트 핸들러) 뒤에는 `revalidateTag`로 그 태그만 다시 만든다. `revalidatePath('/')`로 전체를 비우지 않는다.
- 태그 이름은 `features/<기능>/constants.ts`에 상수로 둔다(A4).

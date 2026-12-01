# 검색 노출 규칙 (G)

설정 `frontend.seo`가 `true`일 때만 적용한다(보통 `frontend.framework`가 `next`). 로그인 뒤에서만 쓰는 업무 웹앱은 G1의 `robots: noindex` 하나만 적용한다.

메타 문구를 만들 때는 외부 플러그인 `claude-seo`의 하위 스킬을 짚을 수 있다(skills-map.md 11절). 하네스의 규칙과 기계 검사는 그 플러그인 없이 돈다.

## G1. 경로마다 메타데이터가 있다

- 규칙: 공개 경로마다 `metadata`나 `generateMetadata`로 아래 값을 준다.
  - `title`: 경로마다 다르다. 설정 `seo.title`의 길이(기본 10~60자) 안. 사이트 이름은 `title.template` 한 곳에서 붙인다.
  - `description`: 경로마다 다르다. 기본 50~160자. 그 화면에 실제로 있는 내용을 쓴다.
  - `alternates.canonical`: 검색 파라미터를 뺀 정본 주소.
  - Open Graph(`openGraph.title`, `description`, `images`, `url`, `type`)와 `twitter.card`.
  - `<html lang>`: 설정 `project.language`.
  - `robots`: 공개 경로는 색인 허용, 로그인 뒤 경로와 미리 보기 배포는 `noindex`.
- 왜: 같은 title과 description이 모든 경로에 붙으면 검색 결과와 공유 미리보기에서 화면을 가를 수 없다.
- 확인 방법: 빌드한 결과의 경로마다 `<head>`를 본다.
- 기계로 막는 법: `scripts/seo-audit.mjs`(title 중복과 길이, description 유무와 길이, canonical, og 필수 값, `lang`, `robots`).
- 근거 강도: 관례(검색 엔진 지침).

## G2. 메타 값은 한 곳에서 만든다

- 규칙: 메타 객체는 `lib/seo.ts`의 함수(`buildMetadata({ title, description, path, image })`)로 만든다. 경로 파일에 Open Graph 객체를 손으로 다시 쓰지 않는다(A4). 메타 문구도 W3(slop 문구)를 따른다. 느낌표, "최고의", "혁신적인" 같은 꾸밈말을 쓰지 않는다.
- 왜: 경로마다 손으로 쓰면 og와 title이 어긋나고, 사이트 이름과 기본 이미지가 경로마다 달라진다.
- 확인 방법: `openGraph:`를 검색해 `lib/seo.ts` 밖에서 나오는지 본다.
- 기계로 막는 법: 없음. 리뷰 항목.
- 근거 강도: 관례.

## G3. 제목 구조와 구조화 데이터

- 규칙: 경로마다 `h1`은 하나다. 구조화 데이터(JSON-LD)는 화면 종류에 맞는 것 하나(`Organization`, `Article`, `Product`, `BreadcrumbList` 등)를 서버 컴포넌트에서 `<script type="application/ld+json">`로 넣는다. 화면에 없는 내용(가짜 별점, 가짜 후기)을 넣지 않는다.
- 왜: 가짜 구조화 데이터는 검색 엔진 지침 위반이고, 화면과 어긋난 값은 신뢰를 잃는다.
- 확인 방법: 경로마다 `h1` 수와 JSON-LD를 본다.
- 기계로 막는 법: `seo-audit`의 `h1` 수와 JSON-LD 파싱.
- 근거 강도: 관례.

## G4. sitemap과 robots

- 규칙: `app/sitemap.ts`와 `app/robots.ts`로 만든다(정적 파일을 손으로 고치지 않는다). sitemap에는 공개 경로만, robots에는 sitemap 주소를 적는다. 다국어면 `alternates.languages`(hreflang).
- 왜: 손으로 고친 sitemap은 경로가 늘어도 따라오지 않는다.
- 확인 방법: `/sitemap.xml`, `/robots.txt` 응답을 본다.
- 기계로 막는 법: `seo-audit`의 `robots.txt`, `sitemap.xml` 응답 검사.
- 근거 강도: 관례.

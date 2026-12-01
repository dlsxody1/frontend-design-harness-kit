import type { Metadata } from 'next';

// 메타데이터를 만드는 함수 하나(rules/seo.md G2). 경로 파일에 Open Graph 객체를 손으로 다시 쓰지 않는다.
// 문구는 W3를 따른다: 느낌표, "최고의", "혁신적인" 같은 꾸밈말을 쓰지 않고 그 화면에 실제로 있는 내용을 쓴다.
export const SITE = {
  name: '사이트 이름',
  origin: 'https://example.com', // 운영 주소. 미리 보기 배포에서는 환경 변수로 바꾼다
  locale: 'ko_KR',
  defaultImage: '/og-default.png', // 1200x630
} as const;

export interface PageMeta {
  title: string; // 10~60자(설정 seo.title). 사이트 이름은 layout의 title.template이 붙인다
  description: string; // 50~160자(설정 seo.description)
  path: string; // '/'로 시작하는 정본 경로(검색 파라미터 없이)
  image?: string;
  noindex?: boolean; // 로그인 뒤 경로, 미리 보기 배포
  type?: 'website' | 'article';
}

export function buildMetadata({ title, description, path, image = SITE.defaultImage, noindex = false, type = 'website' }: PageMeta): Metadata {
  const url = new URL(path, SITE.origin).toString();
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: { title, description, url, siteName: SITE.name, locale: SITE.locale, type, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

// 구조화 데이터(G3). 화면에 있는 내용만 넣는다(가짜 별점, 가짜 후기 금지).
export function organizationJsonLd() {
  return { '@context': 'https://schema.org', '@type': 'Organization', name: SITE.name, url: SITE.origin };
}

// 사용 예(src/app/orders/page.tsx):
//   export const metadata = buildMetadata({ title: '주문 목록', description: '...', path: '/orders' });
//   동적 경로는 export async function generateMetadata({ params }) { return buildMetadata({ ... }); }

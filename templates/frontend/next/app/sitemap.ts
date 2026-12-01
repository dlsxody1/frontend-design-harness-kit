import type { MetadataRoute } from 'next';
import { SITE } from '../lib/seo';

// 공개 경로만 넣는다(rules/seo.md G4). 로그인 뒤 경로는 넣지 않는다.
// 동적 경로(글, 상품)는 데이터 함수로 목록을 불러와 더한다.
const PUBLIC_PATHS = ['/'] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  return PUBLIC_PATHS.map((path) => ({ url: new URL(path, SITE.origin).toString(), lastModified: now }));
}

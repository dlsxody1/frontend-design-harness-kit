import type { MetadataRoute } from 'next';
import { SITE } from '../lib/seo';

// robots(rules/seo.md G4). 미리 보기 배포는 모두 막는다(색인되면 운영과 겹친다).
const IS_PRODUCTION = process.env.VERCEL_ENV ? process.env.VERCEL_ENV === 'production' : process.env.NODE_ENV === 'production';

export default function robots(): MetadataRoute.Robots {
  if (!IS_PRODUCTION) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/admin/'] },
    sitemap: new URL('/sitemap.xml', SITE.origin).toString(),
  };
}

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { organizationJsonLd, SITE } from '../lib/seo';

// 뿌리 layout은 서버 컴포넌트다('use client'를 붙이지 않는다, rules/architecture.md A7).
// 사이트 이름은 title.template 한 곳에서 붙인다(G1). lang은 harness.config.json의 project.language.
export const metadata: Metadata = {
  metadataBase: new URL(SITE.origin),
  title: { default: SITE.name, template: `%s | ${SITE.name}` },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {children}
        {/* JSON 안의 "<"를 이스케이프한다. 값에 "</script>"가 들어 있어도 스크립트가 끝나지 않게(G3) */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd()).replace(/</g, '\\u003c') }} />
      </body>
    </html>
  );
}

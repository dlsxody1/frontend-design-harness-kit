import type { NextConfig } from 'next';

// harness.config.json의 frontend.reactCompiler와 같은 값으로 둔다(rules/performance.md F2).
// Next에서 React Compiler를 켜려면 babel-plugin-react-compiler를 개발 의존성으로 더한다.
// Next 16부터 reactCompiler는 맨 위 옵션이다. Next 15면 experimental.reactCompiler로 옮긴다.
const nextConfig: NextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  images: {
    // 외부 이미지 출처를 하나씩 적는다. 무작위 사진 서비스(picsum, pravatar 등)를 넣지 않는다(rules/anti-patterns.md X12).
    remotePatterns: [],
  },
  experimental: {
    // 묶음 전체 가져오기를 쓰는 라이브러리를 필요한 조각만 싣게 바꾼다(F4)
    optimizePackageImports: [],
  },
};

export default nextConfig;

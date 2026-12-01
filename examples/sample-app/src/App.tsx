import { Suspense } from 'react';
import { Layout } from './components/Layout';
import { navigate, usePathname } from './hooks/useLocation';
import { ROUTES } from './routes';

// 작은 라우터: 주소의 경로로 화면을 고른다. 주소는 hooks/useLocation의 외부 저장소를 구독한다.
export function App() {
  const path = usePathname();
  const Screen = ROUTES.find((r) => r.path === path)?.component;
  return (
    <Layout path={path} navigate={navigate}>
      <Suspense fallback={null}>{Screen ? <Screen /> : <p>없는 화면입니다.</p>}</Suspense>
    </Layout>
  );
}

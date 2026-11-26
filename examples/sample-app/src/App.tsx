import { useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { ROUTES } from './routes';

// 작은 라우터: 주소의 경로로 화면을 고른다.
export function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = (to: string) => {
    window.history.pushState(null, '', to);
    setPath(to);
  };
  const route = ROUTES.find((r) => r.path === path);
  const Screen = route?.component;
  return (
    <Layout path={path} navigate={navigate}>
      {Screen ? <Screen /> : <p>없는 화면입니다.</p>}
    </Layout>
  );
}

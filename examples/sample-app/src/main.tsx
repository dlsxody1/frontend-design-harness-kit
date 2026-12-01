import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createQueryClient } from './app/queryClient';
import './styles/tokens.css';

// 표본 앱은 실제 서버가 없다. 목 서버(MSW)를 먼저 띄우고 그린다(T3).
// 목 서버는 따로 된 조각으로 늦게 불러와 첫 화면 번들에 넣지 않는다(F4).
async function startMockServer() {
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
}

const queryClient = createQueryClient();

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}

// 목 서버를 띄우지 못해도 화면은 그린다. 요청은 실패하고 화면마다 오류 문구와 다시 불러오기가 보인다(T4).
// 원인은 콘솔에 남긴다(서비스 워커를 막은 브라우저, public/mockServiceWorker.js 없음 등).
startMockServer()
  .catch((error: unknown) => {
    // oxlint-disable-next-line no-console -- 개발 모드에서 목 서버 실패 원인을 알리는 유일한 자리
    console.error('목 서버를 띄우지 못했다. 목 없이 그린다.', error);
  })
  .finally(render);

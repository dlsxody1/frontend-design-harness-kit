import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

// 개발 서버의 목 모드. main.tsx가 렌더 전에 늦게 불러와 시작한다(첫 화면 번들에 넣지 않는다, F4):
//   const { worker } = await import('./mocks/browser');
//   await worker.start({ onUnhandledRequest: 'bypass', quiet: true });
export const worker = setupWorker(...handlers);

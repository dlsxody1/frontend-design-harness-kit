import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

// 개발 서버의 목 모드. main.tsx가 렌더 전에 시작한다.
export const worker = setupWorker(...handlers);

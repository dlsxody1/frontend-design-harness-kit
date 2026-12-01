import { setupServer } from 'msw/node';
import { handlers } from './handlers';

// 시험의 목 서버. src/test/setup.ts가 시작하고 시험마다 되돌린다.
export const server = setupServer(...handlers);

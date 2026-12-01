import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from '../mocks/node';
import { setScenario } from '../mocks/scenario';

// 모든 시험(node, jsdom)의 공통 준비: 목 서버를 띄우고 시험마다 핸들러와 시나리오를 되돌린다(rules/testing.md T3).
// 핸들러에 없는 요청은 실패로 본다(목에 없는 서버 호출을 숨기지 않는다).
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  setScenario(null);
});
afterAll(() => server.close());

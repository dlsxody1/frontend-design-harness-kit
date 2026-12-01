import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import { API_PATH } from '../constants/api';
import { books, loans, longBooks, manyBooks, members } from './data';
import { getScenario, type Scenario } from './scenario';

// 목 서버 핸들러 한 벌. 개발 서버(browser.ts)와 시험(node.ts)이 같이 쓴다(T3).
// 경로는 출처를 가리지 않게 '*'로 시작한다(브라우저는 개발 서버 주소, 시험은 http://localhost).
const LATENCY_MS = 150;

function respond<T extends JsonBodyType>(scenario: Scenario, pick: (s: Scenario) => T) {
  if (scenario === 'error') return HttpResponse.json({ message: '목 서버 오류' }, { status: 500 });
  return HttpResponse.json(pick(scenario));
}

async function wait(scenario: Scenario) {
  if (scenario === 'loading') await delay('infinite');
  else await delay(LATENCY_MS);
}

export const handlers = [
  http.get(`*${API_PATH.books}`, async () => {
    const s = getScenario();
    await wait(s);
    return respond(s, (x) => (x === 'empty' ? [] : x === 'many' ? manyBooks : x === 'long' ? longBooks : books));
  }),
  http.get(`*${API_PATH.members}`, async () => {
    const s = getScenario();
    await wait(s);
    return respond(s, (x) => (x === 'empty' ? [] : members));
  }),
  http.get(`*${API_PATH.loans}`, async () => {
    const s = getScenario();
    await wait(s);
    return respond(s, (x) => (x === 'empty' ? [] : loans));
  }),
];

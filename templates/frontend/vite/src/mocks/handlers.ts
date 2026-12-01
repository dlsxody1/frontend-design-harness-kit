import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import { getScenario, type Scenario } from './scenario';

// 목 서버 핸들러 한 벌. 개발 서버(browser.ts)와 시험(node.ts)이 같이 쓴다(rules/testing.md T3).
// 경로는 출처를 가리지 않게 '*'로 시작한다(브라우저는 개발 서버 주소, 시험은 http://localhost).
// 아래 items는 예시다. 프로젝트의 자원마다 핸들러를 더하고, 자료는 mocks/data.ts에 둔다.
const LATENCY_MS = 150;

interface Item {
  id: string;
  name: string;
}

const items: Item[] = [
  { id: '1', name: '첫 항목' },
  { id: '2', name: '둘째 항목' },
];
const manyItems: Item[] = Array.from({ length: 1000 }, (_, i) => ({ id: String(i + 1), name: `항목 ${i + 1}` }));
const longItems: Item[] = items.map((x) => ({ ...x, name: `${x.name}: 화면에서 잘리는지 보려고 일부러 아주 길게 쓴 이름과 설명이 이어지는 경우` }));

function respond<T extends JsonBodyType>(scenario: Scenario, pick: (s: Scenario) => T) {
  if (scenario === 'error') return HttpResponse.json({ message: '목 서버 오류' }, { status: 500 });
  return HttpResponse.json(pick(scenario));
}

async function wait(scenario: Scenario) {
  if (scenario === 'loading') await delay('infinite');
  else await delay(LATENCY_MS);
}

export const handlers = [
  http.get('*/api/items', async () => {
    const s = getScenario();
    await wait(s);
    return respond(s, (x) => (x === 'empty' ? [] : x === 'many' ? manyItems : x === 'long' ? longItems : items));
  }),
];

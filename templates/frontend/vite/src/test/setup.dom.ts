import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll } from 'vitest';

// jsdom은 전역 AbortController를 자기 것으로 바꾸는데, Node의 fetch는 jsdom의 AbortSignal을 받지 않는다
// ("Expected signal to be an instance of AbortSignal"). 쿼리 함수가 넘기는 signal을 시험에서만 떼어 낸다.
// 실제 브라우저에서는 그대로 넘어가 늦은 요청을 끊는다. MSW가 fetch를 감싼 뒤(setup.ts의 beforeAll) 그 바깥을 감싼다.
beforeAll(() => {
  const mockedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    if (!init?.signal) return mockedFetch(input, init);
    const { signal: _jsdomSignal, ...rest } = init;
    return mockedFetch(input, rest);
  };
});

// 그린 것을 지우고 주소를 처음으로 되돌린다(조회 조건이 주소에 남아 다음 시험에 새지 않게).
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

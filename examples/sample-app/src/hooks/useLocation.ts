import { useSyncExternalStore } from 'react';

// 주소(경로와 검색 파라미터)를 바깥 시스템으로 보고 구독한다(A6: 효과로 맞추지 않는다).
// 경로를 옮기면 pushState, 조건을 바꾸면 replaceState(뒤로 가기 기록을 조건마다 쌓지 않는다).
const CHANGE_EVENT = 'app:locationchange';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const getPath = () => window.location.pathname;
const getSearch = () => window.location.search;

export function navigate(to: string): void {
  window.history.pushState(null, '', to);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, getPath, () => '/');
}

// 검색 파라미터 하나를 상태처럼 쓴다. 값이 기본값이면 주소에서 지운다.
export function useSearchParam(name: string, defaultValue: string): [string, (next: string) => void] {
  const search = useSyncExternalStore(subscribe, getSearch, () => '');
  const value = new URLSearchParams(search).get(name) ?? defaultValue;
  const setValue = (next: string) => setSearchParams({ [name]: next === defaultValue ? null : next });
  return [value, setValue];
}

// 여러 파라미터를 한 번에 바꾼다(초기화처럼 함께 바뀌어야 하는 값). null이나 빈 글이면 지운다.
export function setSearchParams(updates: Record<string, string | null>): void {
  const url = new URL(window.location.href);
  for (const [key, val] of Object.entries(updates)) {
    if (val === null || val === '') url.searchParams.delete(key);
    else url.searchParams.set(key, val);
  }
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

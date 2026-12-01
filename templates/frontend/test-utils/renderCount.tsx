import { Profiler, type ReactNode } from 'react';

// 렌더 횟수 시험 도우미(rules/testing.md T6). Profiler가 감싼 트리가 커밋된 횟수를 센다.
// 다시 그리기가 요구 사항인 곳에만 쓴다. 그 밖에 쓰면 구현 세부 시험이 된다.
//
//   const counter = createRenderCounter();
//   renderWithProviders(<counter.Counted id="page"><BooksPage /></counter.Counted>);
//   counter.reset();
//   await user.click(...);
//   expect(counter.count('page')).toBe(1); // 거른 목록을 useEffect로 상태에 맞추면 2가 된다
export function createRenderCounter() {
  const counts = new Map<string, number>();
  function Counted({ id, children }: { id: string; children: ReactNode }) {
    return (
      <Profiler id={id} onRender={(profilerId) => counts.set(profilerId, (counts.get(profilerId) ?? 0) + 1)}>
        {children}
      </Profiler>
    );
  }
  return {
    Counted,
    count: (id: string) => counts.get(id) ?? 0,
    reset: () => counts.clear(),
  };
}

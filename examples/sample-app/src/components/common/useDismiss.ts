import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

// 떠 있는 창과 덮는 창이 함께 쓰는 닫힘 장치. 문서 리스너는 이 파일에만 둔다.
// 바깥 누름(inside 목록 밖)과 Esc로 닫는다. 여러 창이 열려 있으면 맨 위 창 하나만 닫는다.
const stack: symbol[] = [];

export function useDismiss(open: boolean, inside: RefObject<HTMLElement | null>[], onDismiss: () => void, { outside = true } = {}) {
  const latest = useRef(onDismiss);
  // 렌더 중에 ref를 쓰지 않는다. 그려진 직후(이벤트보다 먼저) 최신 처리기로 바꾼다
  useLayoutEffect(() => {
    latest.current = onDismiss;
  });
  useEffect(() => {
    if (!open) return;
    const id = Symbol('layer');
    stack.push(id);
    const top = () => stack[stack.length - 1] === id;
    const onPointer = (e: PointerEvent) => {
      if (!outside || !top()) return;
      const target = e.target as Node;
      if (inside.some((r) => r.current?.contains(target))) return;
      latest.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !top()) return;
      e.stopPropagation();
      latest.current();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      stack.splice(stack.indexOf(id), 1);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, outside, inside]);
}

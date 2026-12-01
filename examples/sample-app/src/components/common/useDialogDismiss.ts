import { type RefObject, useLayoutEffect, useMemo, useRef } from 'react';
import { useDismiss } from './useDismiss';

// 덮는 창(모달, 서랍) 닫힘 훅. 어두운 바깥 누름과 Esc로 닫고, 닫히면 열 때 포커스가 있던 요소로 돌린다.
// 열 때의 포커스는 렌더 직후(레이아웃 효과)에 한 번만 잡는다(StrictMode에서 창 자신을 잡지 않게).
export function useDialogDismiss(open: boolean, panel: RefObject<HTMLElement | null>, onClose: () => void) {
  const opener = useRef<HTMLElement | null>(null);
  // memo: inside는 useDismiss 효과의 의존값이다. 렌더마다 새 배열이면 효과가 다시 돌아 이 창이 겹친 창 목록의 맨 위로 옮겨 가고(Esc가 엉뚱한 창을 닫음), Compiler를 끈 설정에서도 같아야 한다.
  const inside = useMemo(() => [panel], [panel]);
  useLayoutEffect(() => {
    if (!open) return;
    if (!opener.current) opener.current = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => {
      const back = opener.current;
      opener.current = null;
      setTimeout(() => back?.focus(), 0);
    };
  }, [open, panel]);
  useDismiss(open, inside, onClose);
}

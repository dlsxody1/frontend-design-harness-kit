import { type ReactNode, type RefObject, useMemo, useRef } from 'react';
import { useDismiss } from './useDismiss';

// 떠 있는 창(드롭다운, 칩의 창, 검색 후보). 기준 요소 아래에 뜨고 바깥 누름과 Esc로 닫힌다. 닫히면 기준 요소로 포커스를 돌린다.
export function Overlay({ open, anchorRef, onClose, children, label }: { open: boolean; anchorRef: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode; label: string }) {
  const panel = useRef<HTMLDivElement>(null);
  // memo: inside는 useDismiss 효과의 의존값이다. 렌더마다 새 배열이면 효과가 다시 돌아 이 창이 겹친 창 목록의 맨 위로 옮겨 가고(Esc가 엉뚱한 창을 닫음), Compiler를 끈 설정에서도 같아야 한다.
  const inside = useMemo(() => [panel, anchorRef], [anchorRef]);
  useDismiss(open, inside, () => {
    onClose();
    anchorRef.current?.focus();
  });
  if (!open) return null;
  return (
    <div ref={panel} data-overlay data-open aria-label={label} className="absolute top-full left-0 z-20 mt-1 min-w-full rounded-control border border-line bg-surface p-1 shadow-float">
      {children}
    </div>
  );
}

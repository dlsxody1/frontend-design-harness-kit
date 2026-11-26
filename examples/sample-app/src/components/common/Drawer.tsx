import { type ReactNode, useRef } from 'react';
import { useDialogDismiss } from './useDialogDismiss';

// 오른쪽 서랍. 표 위를 덮는다(표의 폭을 줄이지 않는다). 바깥 누름과 Esc로 닫힌다.
export function Drawer({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogDismiss(open, panel, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-scrim" data-backdrop>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="flex h-full w-drawer max-w-full flex-col bg-surface shadow-float focus:outline-none">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-title font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-control px-2 py-1 text-ink-muted hover:bg-canvas">
            닫기
          </button>
        </header>
        <div className="flex-1 overflow-auto px-5 py-4">{children}</div>
        {footer ? <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer> : null}
      </div>
    </div>
  );
}

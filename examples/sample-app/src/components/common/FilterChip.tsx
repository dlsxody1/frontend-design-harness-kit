import { useRef, useState } from 'react';
import { Overlay } from './Overlay';

export interface ChipOption {
  value: string;
  label: string;
}

// 조회 조건 칩. 누르면 고를 목록이 뜬다. 고르면 닫힌다. 고른 항목은 글자색과 굵기로 보인다(체크 아이콘을 두지 않는다).
export function FilterChip({ label, value, options, onChange }: { label: string; value: string; options: ChipOption[]; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);
  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        data-chip
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-control items-center gap-2 rounded-control border bg-surface px-3 whitespace-nowrap focus-visible:border-primary focus-visible:outline-none ${open ? 'border-primary' : 'border-line'}`}
      >
        <span className="text-ink-muted">{label}</span>
        <span>{current?.label ?? '전체'}</span>
      </button>
      <Overlay open={open} anchorRef={trigger} onClose={() => setOpen(false)} label={`${label} 고르기`}>
        <ul role="listbox" aria-label={label} className="flex flex-col">
          {options.map((o) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                  trigger.current?.focus();
                }}
                className={`w-full rounded-control px-3 py-2 text-left whitespace-nowrap hover:bg-canvas ${o.value === value ? 'font-semibold text-primary' : 'text-ink'}`}
              >
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      </Overlay>
    </div>
  );
}

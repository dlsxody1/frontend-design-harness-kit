import { useId } from 'react';

// 폼 입력칸. 이름표는 칸 위에 둔다. 오류는 칸 아래 한 줄.
export function TextField({ label, value, onChange, error, type = 'text', required }: { label: string; value: string; onChange: (v: string) => void; error?: string; type?: string; required?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-ink">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        aria-invalid={Boolean(error)}
        onChange={(e) => onChange(e.target.value)}
        className={`h-control rounded-control border bg-surface px-3 focus:border-primary focus:outline-none ${error ? 'border-danger' : 'border-line'}`}
      />
      {error ? <span className="text-danger">{error}</span> : null}
    </div>
  );
}

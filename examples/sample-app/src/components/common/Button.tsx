import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'text';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-surface border-primary hover:bg-primary-strong active:bg-primary-strong',
  secondary: 'bg-surface text-ink border-line hover:bg-canvas active:bg-line',
  danger: 'bg-surface text-danger border-danger hover:bg-danger-soft active:bg-danger-soft',
  text: 'bg-transparent text-primary border-transparent hover:bg-primary-soft active:bg-primary-soft',
};

export function Button({ variant = 'secondary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-control items-center justify-center gap-1 rounded-control border px-3 whitespace-nowrap focus-visible:border-primary focus-visible:outline-none disabled:opacity-50 ${VARIANT[variant]} ${className}`}
      {...rest}
    />
  );
}

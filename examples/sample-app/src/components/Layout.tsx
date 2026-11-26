import type { ReactNode } from 'react';
import { ROUTES } from '../routes';

// 화면 틀: 상단 바, 왼쪽 메뉴, 본문. 본문 폭은 고정하지 않는다.
export function Layout({ path, navigate, children }: { path: string; navigate: (to: string) => void; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center border-b border-line bg-surface px-gutter">
        <span className="text-title font-semibold">도서 대여 관리</span>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="메뉴" className="w-nav shrink-0 border-r border-line bg-surface p-3">
          <ul className="flex flex-col gap-1">
            {ROUTES.filter((r) => r.menu).map((r) => (
              <li key={r.path}>
                <a
                  href={r.path}
                  aria-current={r.path === path ? 'page' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(r.path);
                  }}
                  className={`block rounded-control px-3 py-2 ${r.path === path ? 'bg-primary-soft font-semibold text-primary' : 'text-ink hover:bg-canvas'}`}
                >
                  {r.menu}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-auto p-gutter">{children}</main>
      </div>
    </div>
  );
}

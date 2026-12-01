import type { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
}

// 읽기 표. 머리는 한 줄, 한 칸에 한 값. 행을 누르면 onRowClick. 표 카드는 남는 높이를 채우고 표 안에서 스크롤한다.
// error면 오류는 0건이 아니므로 건수를 숨긴다. 빈 칸 문구(emptyText)는 부르는 쪽이 오류용으로 준다(T4).
export function DataTable<T>({ columns, rows, rowKey, onRowClick, loading, error, emptyText = '조건에 맞는 항목이 없습니다.' }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; onRowClick?: (row: T) => void; loading?: boolean; error?: boolean; emptyText?: string }) {
  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-card border border-line bg-surface" data-card aria-busy={loading || undefined}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-canvas">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={`border-b border-line px-3 py-2 font-semibold whitespace-nowrap ${align(c.align)}`}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-ink-muted">
                  불러오는 중
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-ink-muted">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
                  className={onRowClick ? 'cursor-pointer hover:bg-canvas focus-visible:bg-primary-soft focus-visible:outline-none' : undefined}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={`border-b border-line px-3 py-2 whitespace-nowrap ${align(c.align)}`}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {/* 불러오는 동안과 오류일 때는 건수를 모른다. "총 0건"을 보이지 않는다(rules/testing.md T4) */}
      <div className="border-t border-line px-3 py-2 text-ink-muted">{loading || error ? ' ' : `총 ${rows.length}건`}</div>
    </div>
  );
}

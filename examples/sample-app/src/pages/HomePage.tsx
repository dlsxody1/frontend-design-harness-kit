import { books, loans, members } from '../data/mock';

// 처음 화면: 숫자 요약 한 줄.
export function HomePage() {
  const items = [
    { label: '도서', value: books.length },
    { label: '회원', value: members.length },
    { label: '대여 중', value: loans.filter((l) => l.status === 'active').length },
    { label: '연체', value: loans.filter((l) => l.status === 'overdue').length },
  ];
  return (
    <>
      <h1 className="text-title font-semibold">처음</h1>
      <section aria-label="요약" className="grid grid-cols-4 gap-4">
        {items.map((i) => (
          <div key={i.label} data-card className="flex items-center justify-between rounded-card border border-line bg-surface px-4 py-4">
            <span className="text-ink-muted">{i.label}</span>
            <span className="text-title font-semibold">{i.value}</span>
          </div>
        ))}
      </section>
    </>
  );
}

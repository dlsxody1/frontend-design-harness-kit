import type { Book, Loan, Member } from '../../domain/library';

// 처음 화면에서 사서가 처리할 대여 목록을 만든다(A2 순수 함수). 시험: work.test.ts
// 연체(서버가 연체로 정한 대여)와 반납 예정(대여 중)을 반납 예정일이 이른 순으로 둔다.
export interface WorkRow {
  id: string;
  title: string;
  member: string;
  loanedOn: string;
  dueOn: string;
}

export interface TodayWork {
  overdue: WorkRow[];
  upcoming: WorkRow[];
}

const UNKNOWN = '';

export function todayWork({ books, members, loans }: { books: readonly Book[]; members: readonly Member[]; loans: readonly Loan[] }): TodayWork {
  const titleOf = new Map(books.map((b) => [b.id, b.title]));
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  const toRow = (l: Loan): WorkRow => ({ id: l.id, title: titleOf.get(l.bookId) ?? UNKNOWN, member: nameOf.get(l.memberId) ?? UNKNOWN, loanedOn: l.loanedOn, dueOn: l.dueOn });
  const byDue = (a: WorkRow, b: WorkRow) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id);
  return {
    overdue: loans.filter((l) => l.status === 'overdue').map(toRow).sort(byDue),
    upcoming: loans.filter((l) => l.status === 'active').map(toRow).sort(byDue),
  };
}

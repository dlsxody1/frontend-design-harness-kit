import { describe, expect, it } from 'vitest';
import type { Book, Loan, Member } from '../../domain/library';
import { todayWork } from './work';

const book = (id: string, title: string): Book => ({ id, title, author: '', category: '', status: 'loaned', acquiredOn: '2026-01-01' });
const member = (id: string, name: string): Member => ({ id, name, phone: '', joinedOn: '2026-01-01', grade: '일반' });
const loan = (id: string, status: Loan['status'], dueOn: string, bookId = 'B1', memberId = 'M1'): Loan => ({ id, bookId, memberId, loanedOn: '2026-11-01', dueOn, returnedOn: null, status });

describe('todayWork', () => {
  const books = [book('B1', '바다의 기억'), book('B2', '작은 정원')];
  const members = [member('M1', '김하늘'), member('M2', '이도윤')];

  it('연체와 대여 중을 나누고 반납 예정일이 이른 순으로 둔다(반납한 대여는 뺀다)', () => {
    const work = todayWork({ books, members, loans: [loan('L3', 'active', '2026-11-20'), loan('L1', 'overdue', '2026-11-10'), loan('L2', 'active', '2026-11-12', 'B2', 'M2'), loan('L4', 'returned', '2026-11-01')] });
    expect(work.overdue.map((r) => r.id)).toEqual(['L1']);
    expect(work.upcoming.map((r) => [r.id, r.title, r.member])).toEqual([
      ['L2', '작은 정원', '이도윤'],
      ['L3', '바다의 기억', '김하늘'],
    ]);
  });

  it('반납 예정일이 같으면 대여 번호 순이다', () => {
    const work = todayWork({ books, members, loans: [loan('L9', 'active', '2026-11-12'), loan('L2', 'active', '2026-11-12')] });
    expect(work.upcoming.map((r) => r.id)).toEqual(['L2', 'L9']);
  });

  it('목록에 없는 책이나 회원은 빈 글로 둔다(화면이 깨지지 않게)', () => {
    const work = todayWork({ books: [], members: [], loans: [loan('L1', 'overdue', '2026-11-10')] });
    expect(work.overdue[0]).toMatchObject({ title: '', member: '' });
  });

  it('대여가 없으면 두 목록 모두 비어 있다', () => {
    expect(todayWork({ books, members, loans: [] })).toEqual({ overdue: [], upcoming: [] });
  });
});

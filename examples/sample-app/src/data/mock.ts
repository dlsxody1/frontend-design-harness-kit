// 목 데이터. 실제 서버 대신 쓴다. 이름과 책은 지어낸 것이다.
export type BookStatus = 'available' | 'loaned' | 'repair';
export type LoanStatus = 'active' | 'returned' | 'overdue';

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  status: BookStatus;
  acquiredOn: string;
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  joinedOn: string;
  grade: '일반' | '우수';
}

export interface Loan {
  id: string;
  bookId: string;
  memberId: string;
  loanedOn: string;
  dueOn: string;
  returnedOn: string | null;
  status: LoanStatus;
}

export const BOOK_STATUS_LABEL: Record<BookStatus, string> = { available: '대여 가능', loaned: '대여 중', repair: '수선 중' };
export const LOAN_STATUS_LABEL: Record<LoanStatus, string> = { active: '대여 중', returned: '반납', overdue: '연체' };

const titles = ['바다의 기억', '작은 정원', '도시의 밤', '별을 세는 법', '오래된 지도', '숲으로 가는 길', '두 번째 계절', '푸른 책상', '겨울 일기', '시간의 강', '조용한 오후', '마지막 정거장'];
const authors = ['한서윤', '박도현', '이하린', '최민재', '정유나', '강태오'];
const categories = ['소설', '에세이', '과학', '역사', '아동'];
const names = ['김하늘', '이도윤', '박서연', '최지호', '정수아', '윤시우', '장예린', '임준서', '한지민', '오태현', '서나은', '신우진'];

const day = (offset: number) => {
  const d = new Date(Date.UTC(2026, 10, 1) + offset * 86400000);
  return d.toISOString().slice(0, 10);
};

export const books: Book[] = titles.map((title, i) => ({
  id: `B${String(i + 1).padStart(3, '0')}`,
  title,
  author: authors[i % authors.length],
  category: categories[i % categories.length],
  status: (['available', 'loaned', 'available', 'repair'] as BookStatus[])[i % 4],
  acquiredOn: day(-400 + i * 23),
}));

export const members: Member[] = names.map((name, i) => ({
  id: `M${String(i + 1).padStart(3, '0')}`,
  name,
  phone: `010-${String(2000 + i * 37).padStart(4, '0')}-${String(5000 + i * 91).padStart(4, '0')}`,
  joinedOn: day(-300 + i * 17),
  grade: i % 3 === 0 ? '우수' : '일반',
}));

export const loans: Loan[] = Array.from({ length: 30 }, (_, i) => {
  const loanedOn = day(i - 10);
  const status: LoanStatus = i % 5 === 0 ? 'overdue' : i % 3 === 0 ? 'returned' : 'active';
  return {
    id: `L${String(i + 1).padStart(4, '0')}`,
    bookId: books[i % books.length].id,
    memberId: members[(i * 5) % members.length].id,
    loanedOn,
    dueOn: day(i + 4),
    returnedOn: status === 'returned' ? day(i - 2) : null,
    status,
  };
});

export const bookById = (id: string) => books.find((b) => b.id === id);
export const memberById = (id: string) => members.find((m) => m.id === id);

// 서버 지연 흉내
export function fetchLater<T>(value: T, ms = 150): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

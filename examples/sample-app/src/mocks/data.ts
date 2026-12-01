// 목 서버가 내주는 자료. 이름과 책은 지어낸 것이다. 화면과 훅은 이 파일을 직접 가져오지 않고 api 층을 거친다(T3).
import type { Book, BookStatus, Loan, LoanStatus, Member } from '../domain/library';

const titles = ['바다의 기억', '작은 정원', '도시의 밤', '별을 세는 법', '오래된 지도', '숲으로 가는 길', '두 번째 계절', '푸른 책상', '겨울 일기', '시간의 강', '조용한 오후', '마지막 정거장'];
const authors = ['한서윤', '박도현', '이하린', '최민재', '정유나', '강태오'];
const categories = ['소설', '에세이', '과학', '역사', '아동'];
const names = ['김하늘', '이도윤', '박서연', '최지호', '정수아', '윤시우', '장예린', '임준서', '한지민', '오태현', '서나은', '신우진'];
const BOOK_STATUS_CYCLE: BookStatus[] = ['available', 'loaned', 'available', 'repair'];

const day = (offset: number) => {
  const d = new Date(Date.UTC(2026, 10, 1) + offset * 86400000);
  return d.toISOString().slice(0, 10);
};

function makeBook(i: number, title: string, author: string): Book {
  return {
    id: `B${String(i + 1).padStart(3, '0')}`,
    title,
    author,
    category: categories[i % categories.length]!,
    status: BOOK_STATUS_CYCLE[i % BOOK_STATUS_CYCLE.length]!,
    acquiredOn: day(-400 + i * 23),
  };
}

export const books: Book[] = titles.map((title, i) => makeBook(i, title, authors[i % authors.length]!));

export const members: Member[] = names.map((name, i) => ({
  id: `M${String(i + 1).padStart(3, '0')}`,
  name,
  phone: `010-${String(2000 + i * 37).padStart(4, '0')}-${String(5000 + i * 91).padStart(4, '0')}`,
  joinedOn: day(-300 + i * 17),
  grade: i % 3 === 0 ? '우수' : '일반',
}));

export const loans: Loan[] = Array.from({ length: 30 }, (_, i) => {
  const status: LoanStatus = i % 5 === 0 ? 'overdue' : i % 3 === 0 ? 'returned' : 'active';
  return {
    id: `L${String(i + 1).padStart(4, '0')}`,
    bookId: books[i % books.length]!.id,
    memberId: members[(i * 5) % members.length]!.id,
    loanedOn: day(i - 10),
    dueOn: day(i + 4),
    returnedOn: status === 'returned' ? day(i - 2) : null,
    status,
  };
});

// 시나리오 many: 1,000권
export const manyBooks: Book[] = Array.from({ length: 1000 }, (_, i) => makeBook(i, `${titles[i % titles.length]} ${Math.floor(i / titles.length) + 1}권`, authors[i % authors.length]!));

// 시나리오 long: 아주 긴 제목과 지은이
export const longBooks: Book[] = books.map((b, i) => ({
  ...b,
  title: `${b.title}: 오래된 도서관 서가 맨 아래 칸에서 찾은 손글씨 메모와 함께 읽는 개정 증보판 ${i + 1}`,
  author: `${b.author} 외 공동 저자와 옮긴이 여러 명`,
}));

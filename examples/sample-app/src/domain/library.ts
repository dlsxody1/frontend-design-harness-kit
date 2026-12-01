// 도서 대여 업무의 타입. React와 서버 꼴을 모른다(A1 domain 층).
export type BookStatus = 'available' | 'loaned' | 'repair';
export type LoanStatus = 'active' | 'returned' | 'overdue';
export type MemberGrade = '일반' | '우수';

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
  grade: MemberGrade;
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

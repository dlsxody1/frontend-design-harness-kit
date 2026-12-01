import { useBooksQuery } from '../../hooks/queries/books';
import { useLoansQuery } from '../../hooks/queries/loans';
import { useMembersQuery } from '../../hooks/queries/members';
import { todayWork } from './work';

// 처음 화면의 상태 훅. 도서, 회원, 대여를 각자의 키로 불러오고(같은 자료는 캐시 한 벌, F5) 순수 함수로 합친다(A2).
export function useTodayWork() {
  const books = useBooksQuery();
  const members = useMembersQuery();
  const loans = useLoansQuery();
  const queries = [books, members, loans];
  const isError = queries.some((q) => q.isError);
  const isPending = !isError && queries.some((q) => q.isPending);
  const work = books.data && members.data && loans.data ? todayWork({ books: books.data, members: members.data, loans: loans.data }) : { overdue: [], upcoming: [] };
  const refetch = () => {
    for (const q of queries) if (q.isError) void q.refetch();
  };
  return { ...work, isPending, isError, refetch };
}

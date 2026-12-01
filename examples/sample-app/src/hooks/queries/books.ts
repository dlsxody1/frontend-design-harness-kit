import { useQuery } from '@tanstack/react-query';
import { fetchBooks } from '../../api/books';
import { BOOK_LIST_STALE_MS } from '../../constants/cache';
import type { Book } from '../../domain/library';

// 도서 쿼리 키 팩토리와 쿼리 훅. 둘 이상의 기능(도서, 처음)이 같은 자료를 쓰므로 공용 state 층에 둔다(A1).
// 같은 자료는 이 키 하나로만 불러온다. 화면이 일부만 쓰면 select로 고른다(F1, F5).
// 바꾸기를 더하면 onSuccess에서 queryClient.invalidateQueries({ queryKey: bookKeys.lists() })로 목록만 무효화한다.
export const bookKeys = {
  all: ['books'] as const,
  lists: () => [...bookKeys.all, 'list'] as const,
};

export function useBooksQuery<T = Book[]>(select?: (books: Book[]) => T) {
  return useQuery({
    queryKey: bookKeys.lists(),
    queryFn: ({ signal }) => fetchBooks(signal),
    staleTime: BOOK_LIST_STALE_MS,
    select,
  });
}

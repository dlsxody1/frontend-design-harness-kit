import { setSearchParams, useSearchParam } from '../../hooks/useLocation';
import { ALL, BOOK_FILTER_PARAM } from './constants';
import { type BookFilters, isFilterChanged } from './filter';

// 도서 조회 조건: 주소의 검색 파라미터가 정본이다(A5). 계산은 filter.ts의 순수 함수를 부른다(A2).
export function useBookFilters() {
  const [category, setCategory] = useSearchParam(BOOK_FILTER_PARAM.category, ALL);
  const [status, setStatus] = useSearchParam(BOOK_FILTER_PARAM.status, ALL);
  const [query, setQuery] = useSearchParam(BOOK_FILTER_PARAM.query, '');
  const filters: BookFilters = { category, status, query };
  const reset = () => setSearchParams({ [BOOK_FILTER_PARAM.category]: null, [BOOK_FILTER_PARAM.status]: null, [BOOK_FILTER_PARAM.query]: null });
  return { filters, changed: isFilterChanged(filters), setCategory, setStatus, setQuery, reset };
}

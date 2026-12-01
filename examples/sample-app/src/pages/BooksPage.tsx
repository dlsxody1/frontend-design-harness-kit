import { Button } from '../components/common/Button';
import { DataTable } from '../components/common/DataTable';
import { FilterChip } from '../components/common/FilterChip';
import { SearchField } from '../components/common/SearchField';
import { BOOK_COLUMNS, bookRowKey } from '../features/books/columns';
import { BOOK_STATUS_OPTIONS, BOOK_TEXT } from '../features/books/constants';
import { categoryOptions, filterBooks } from '../features/books/filter';
import { useBooksQuery } from '../hooks/queries/books';
import { useBookFilters } from '../features/books/useBookFilters';

// 도서 목록: 조회 줄(칩, 검색, 초기화)과 읽기 표. 다른 목록 화면도 이 구성을 따른다.
// 화면은 훅을 부르고 그리기만 한다(A3). 거른 목록은 상태가 아니라 렌더 중 계산이다(A5).
export function BooksPage() {
  const { data: books = [], isPending, isError, refetch } = useBooksQuery();
  const { filters, changed, setCategory, setStatus, setQuery, reset } = useBookFilters();
  const rows = filterBooks(books, filters);
  return (
    <>
      <h1 className="text-title font-semibold">{BOOK_TEXT.title}</h1>
      <div className="flex flex-wrap items-center gap-2" role="search">
        <FilterChip label={BOOK_TEXT.categoryChip} value={filters.category} onChange={setCategory} options={categoryOptions(books)} />
        <FilterChip label={BOOK_TEXT.statusChip} value={filters.status} onChange={setStatus} options={BOOK_STATUS_OPTIONS} />
        <SearchField label={BOOK_TEXT.searchLabel} value={filters.query} onChange={setQuery} placeholder={BOOK_TEXT.searchPlaceholder} />
        <Button disabled={!changed} onClick={reset}>
          {BOOK_TEXT.reset}
        </Button>
      </div>
      {isError ? (
        <p role="alert" className="flex items-center gap-2 text-danger">
          {BOOK_TEXT.loadError}
          <Button onClick={() => refetch()}>{BOOK_TEXT.retry}</Button>
        </p>
      ) : null}
      <DataTable columns={BOOK_COLUMNS} rows={rows} rowKey={bookRowKey} loading={isPending} error={isError} emptyText={isError ? BOOK_TEXT.errorEmpty : undefined} />
    </>
  );
}

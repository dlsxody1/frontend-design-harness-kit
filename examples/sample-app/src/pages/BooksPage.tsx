import { useEffect, useMemo, useState } from 'react';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { type Column, DataTable } from '../components/common/DataTable';
import { FilterChip } from '../components/common/FilterChip';
import { SearchField } from '../components/common/SearchField';
import { BOOK_STATUS_LABEL, type Book, type BookStatus, books, fetchLater } from '../data/mock';
import { formatDate } from '../lib/date';

const STATUS_TONE: Record<BookStatus, 'success' | 'primary' | 'warning'> = { available: 'success', loaned: 'primary', repair: 'warning' };

// 도서 목록: 조회 줄(칩, 검색, 초기화)과 읽기 표. 다른 목록 화면도 이 구성을 따른다.
export function BooksPage() {
  const [rows, setRows] = useState<Book[] | null>(null);
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  useEffect(() => {
    fetchLater(books).then(setRows);
  }, []);
  const categories = useMemo(() => [...new Set(books.map((b) => b.category))], []);
  const filtered = (rows ?? []).filter((b) => (category === 'all' || b.category === category) && (status === 'all' || b.status === status) && (!query || b.title.includes(query) || b.author.includes(query)));
  const changed = category !== 'all' || status !== 'all' || query !== '';
  const columns: Column<Book>[] = [
    { key: 'id', header: '번호', render: (b) => b.id },
    { key: 'title', header: '제목', render: (b) => b.title },
    { key: 'author', header: '지은이', render: (b) => b.author },
    { key: 'category', header: '분류', render: (b) => b.category },
    { key: 'status', header: '상태', render: (b) => <Badge tone={STATUS_TONE[b.status]}>{BOOK_STATUS_LABEL[b.status]}</Badge> },
    { key: 'acquiredOn', header: '들인 날', render: (b) => <time dateTime={b.acquiredOn}>{formatDate(b.acquiredOn)}</time> },
  ];
  return (
    <>
      <h1 className="text-title font-semibold">도서</h1>
      <div className="flex flex-wrap items-center gap-2" role="search">
        <FilterChip label="분류" value={category} onChange={setCategory} options={[{ value: 'all', label: '전체' }, ...categories.map((c) => ({ value: c, label: c }))]} />
        <FilterChip label="상태" value={status} onChange={setStatus} options={[{ value: 'all', label: '전체' }, ...Object.entries(BOOK_STATUS_LABEL).map(([value, label]) => ({ value, label }))]} />
        <SearchField label="제목이나 지은이 검색" value={query} onChange={setQuery} placeholder="제목, 지은이" />
        <Button
          disabled={!changed}
          onClick={() => {
            setCategory('all');
            setStatus('all');
            setQuery('');
          }}
        >
          초기화
        </Button>
      </div>
      <DataTable columns={columns} rows={filtered} rowKey={(b) => b.id} loading={rows === null} />
    </>
  );
}

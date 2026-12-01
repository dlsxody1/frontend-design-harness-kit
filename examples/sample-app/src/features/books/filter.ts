import type { Book } from '../../domain/library';
import { ALL, ALL_LABEL } from './constants';

// 도서 조회 조건의 순수 함수. React를 가져오지 않는다(A2). 시험: filter.test.ts
export interface BookFilters {
  category: string;
  status: string;
  query: string;
}

export const EMPTY_BOOK_FILTERS: BookFilters = { category: ALL, status: ALL, query: '' };

export function filterBooks(books: readonly Book[], filters: BookFilters): Book[] {
  const query = filters.query.trim();
  return books.filter(
    (b) =>
      (filters.category === ALL || b.category === filters.category) &&
      (filters.status === ALL || b.status === filters.status) &&
      (!query || b.title.includes(query) || b.author.includes(query)),
  );
}

export function isFilterChanged(filters: BookFilters): boolean {
  return filters.category !== EMPTY_BOOK_FILTERS.category || filters.status !== EMPTY_BOOK_FILTERS.status || filters.query !== EMPTY_BOOK_FILTERS.query;
}

// 분류 선택지: 자료에 있는 분류를 처음 나온 순서대로, 맨 앞에 [전체]
export function categoryOptions(books: readonly Book[]): { value: string; label: string }[] {
  const categories = [...new Set(books.map((b) => b.category))];
  return [{ value: ALL, label: ALL_LABEL }, ...categories.map((c) => ({ value: c, label: c }))];
}

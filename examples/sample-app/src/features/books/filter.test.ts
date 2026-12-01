import { describe, expect, it } from 'vitest';
import type { Book } from '../../domain/library';
import { categoryOptions, EMPTY_BOOK_FILTERS, filterBooks, isFilterChanged } from './filter';

const book = (over: Partial<Book>): Book => ({ id: 'B001', title: '바다의 기억', author: '한서윤', category: '소설', status: 'available', acquiredOn: '2026-01-01', ...over });

const BOOKS = [
  book({ id: 'B001' }),
  book({ id: 'B002', title: '작은 정원', author: '박도현', category: '에세이', status: 'loaned' }),
  book({ id: 'B003', title: '도시의 밤', author: '이하린', category: '소설', status: 'repair' }),
];

describe('filterBooks', () => {
  it('빈 조건이면 모두 돌려준다', () => {
    expect(filterBooks(BOOKS, EMPTY_BOOK_FILTERS)).toHaveLength(3);
  });

  it('분류와 상태를 함께 건다', () => {
    expect(filterBooks(BOOKS, { ...EMPTY_BOOK_FILTERS, category: '소설', status: 'repair' }).map((b) => b.id)).toEqual(['B003']);
  });

  it('검색어는 제목과 지은이에서 찾고 앞뒤 공백을 무시한다', () => {
    expect(filterBooks(BOOKS, { ...EMPTY_BOOK_FILTERS, query: ' 박도현 ' }).map((b) => b.id)).toEqual(['B002']);
    expect(filterBooks(BOOKS, { ...EMPTY_BOOK_FILTERS, query: '정원' }).map((b) => b.id)).toEqual(['B002']);
  });

  it('맞는 것이 없으면 빈 배열이고 원본을 바꾸지 않는다', () => {
    const copy = [...BOOKS];
    expect(filterBooks(BOOKS, { ...EMPTY_BOOK_FILTERS, query: '없는 책' })).toEqual([]);
    expect(BOOKS).toEqual(copy);
  });

  it('빈 목록도 받는다', () => {
    expect(filterBooks([], EMPTY_BOOK_FILTERS)).toEqual([]);
  });
});

describe('isFilterChanged', () => {
  it('처음 조건이면 false, 하나라도 바뀌면 true', () => {
    expect(isFilterChanged(EMPTY_BOOK_FILTERS)).toBe(false);
    expect(isFilterChanged({ ...EMPTY_BOOK_FILTERS, query: 'a' })).toBe(true);
    expect(isFilterChanged({ ...EMPTY_BOOK_FILTERS, status: 'loaned' })).toBe(true);
  });
});

describe('categoryOptions', () => {
  it('처음 나온 순서대로 겹치지 않게, 맨 앞에 전체', () => {
    expect(categoryOptions(BOOKS).map((o) => o.label)).toEqual(['전체', '소설', '에세이']);
  });
});

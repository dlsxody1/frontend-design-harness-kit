import { describe, expect, it } from 'vitest';
import { setScenario } from '../mocks/scenario';
import { fetchBooks } from './books';
import { ApiError } from './client';

// api 층 시험(T1): 목 서버로 응답을 주고 결과를 본다. node 환경.
describe('fetchBooks', () => {
  it('도서 목록을 돌려준다', async () => {
    const books = await fetchBooks();
    expect(books).toHaveLength(12);
    expect(books[0]).toMatchObject({ id: 'B001', title: '바다의 기억' });
  });

  it('서버 오류면 ApiError를 던진다', async () => {
    setScenario('error');
    await expect(fetchBooks()).rejects.toBeInstanceOf(ApiError);
  });
});

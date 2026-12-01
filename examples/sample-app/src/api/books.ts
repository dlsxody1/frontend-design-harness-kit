import { API_PATH } from '../constants/api';
import type { Book } from '../domain/library';
import { getJson } from './client';

// 도서 서버 계약. 서버 꼴과 화면 꼴이 같아 변환이 없다. 서버 꼴이 달라지면 여기서 domain 타입으로 바꾼다.
export function fetchBooks(signal?: AbortSignal): Promise<Book[]> {
  return getJson<Book[]>(API_PATH.books, { signal });
}

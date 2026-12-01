import { API_ORIGIN } from '../constants/api';

// 서버 요청의 공통 처리. 응답이 실패면 ApiError를 던져 서버 상태 라이브러리가 오류 상태로 받게 한다.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`요청 실패 ${status}: ${path}`);
    this.name = 'ApiError';
  }
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(new URL(path, API_ORIGIN), init);
  if (!res.ok) throw new ApiError(res.status, path);
  return (await res.json()) as T;
}

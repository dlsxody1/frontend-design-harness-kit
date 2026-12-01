// 서버 주소와 경로. 화면과 훅은 이 이름만 쓴다(A4).
export const API_ORIGIN = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;

export const API_PATH = {
  books: '/api/books',
  members: '/api/members',
  loans: '/api/loans',
} as const;

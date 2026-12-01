// 서버 상태의 캐시 기준(F5). 자료 종류마다 다시 부르기까지의 시간을 정한다.
// 도서와 회원은 자주 바뀌지 않는다. 대여는 반납과 연체가 바뀌므로 짧게 둔다.
export const BOOK_LIST_STALE_MS = 60_000;
export const MEMBER_LIST_STALE_MS = 60_000;
export const LOAN_LIST_STALE_MS = 15_000;

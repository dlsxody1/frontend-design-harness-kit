import type { BookStatus } from '../../domain/library';

// 도서 기능의 라벨, 톤, 선택지, 주소 파라미터, 캐시 기준. 같은 라벨을 다른 파일에 다시 쓰지 않는다(A4).
export const BOOK_STATUS_LABEL: Record<BookStatus, string> = { available: '대여 가능', loaned: '대여 중', repair: '수선 중' };

export const BOOK_STATUS_TONE: Record<BookStatus, 'success' | 'primary' | 'warning'> = { available: 'success', loaned: 'primary', repair: 'warning' };

export const ALL = 'all';
export const ALL_LABEL = '전체';

export const BOOK_STATUS_OPTIONS = [{ value: ALL, label: ALL_LABEL }, ...Object.entries(BOOK_STATUS_LABEL).map(([value, label]) => ({ value, label }))];

// 조회 조건을 주소에 담는 이름(A5: 공유하고 새로 고쳐도 남을 조건은 검색 파라미터)
export const BOOK_FILTER_PARAM = { category: 'category', status: 'status', query: 'q' } as const;

export const BOOK_TEXT = {
  title: '도서',
  categoryChip: '분류',
  statusChip: '상태',
  searchLabel: '제목이나 지은이 검색',
  searchPlaceholder: '제목, 지은이',
  reset: '초기화',
  loadError: '도서 목록을 불러오지 못했습니다.',
  retry: '다시 불러오기',
  errorEmpty: '목록을 표시할 수 없습니다.',
} as const;

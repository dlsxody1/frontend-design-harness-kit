import { Badge } from '../../components/common/Badge';
import type { Column } from '../../components/common/DataTable';
import type { Book } from '../../domain/library';
import { formatDate } from '../../lib/date';
import { BOOK_STATUS_LABEL, BOOK_STATUS_TONE } from './constants';

// 도서 표의 열 정의. 렌더와 무관하므로 컴포넌트 밖 상수다(F2, C7).
export const BOOK_COLUMNS: Column<Book>[] = [
  { key: 'id', header: '번호', render: (b) => b.id },
  { key: 'title', header: '제목', render: (b) => b.title },
  { key: 'author', header: '지은이', render: (b) => b.author },
  { key: 'category', header: '분류', render: (b) => b.category },
  { key: 'status', header: '상태', render: (b) => <Badge tone={BOOK_STATUS_TONE[b.status]}>{BOOK_STATUS_LABEL[b.status]}</Badge> },
  { key: 'acquiredOn', header: '들인 날', render: (b) => <time dateTime={b.acquiredOn}>{formatDate(b.acquiredOn)}</time> },
];

export const bookRowKey = (b: Book) => b.id;

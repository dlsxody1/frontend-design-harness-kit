import type { Column } from '../../components/common/DataTable';
import { formatDate } from '../../lib/date';
import type { WorkRow } from './work';

// 처음 화면 대여 표의 열 정의. 렌더와 무관하므로 컴포넌트 밖 상수다(F2, C7).
export const WORK_COLUMNS: Column<WorkRow>[] = [
  { key: 'id', header: '대여 번호', render: (r) => r.id },
  { key: 'title', header: '도서', render: (r) => r.title },
  { key: 'member', header: '회원', render: (r) => r.member },
  { key: 'loanedOn', header: '대여일', render: (r) => <time dateTime={r.loanedOn}>{formatDate(r.loanedOn)}</time> },
  { key: 'dueOn', header: '반납 예정일', render: (r) => <time dateTime={r.dueOn}>{formatDate(r.dueOn)}</time> },
];

export const workRowKey = (r: WorkRow) => r.id;

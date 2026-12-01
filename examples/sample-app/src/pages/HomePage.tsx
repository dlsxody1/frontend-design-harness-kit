import { Button } from '../components/common/Button';
import { DataTable } from '../components/common/DataTable';
import { WORK_COLUMNS, workRowKey } from '../features/home/columns';
import { HOME_TEXT } from '../features/home/constants';
import { useTodayWork } from '../features/home/useTodayWork';

// 처음 화면: 사서가 처리할 연체와 반납 예정 대여(rules/anti-patterns.md X6: 숫자 카드 줄 대신 그 일에 쓰는 목록).
// 화면은 훅을 부르고 그리기만 한다(A3). 오류면 알림과 다시 시도, 표에는 빈 문구 대신 오류용 문구(T4).
export function HomePage() {
  const { overdue, upcoming, isPending, isError, refetch } = useTodayWork();
  const sections = [
    { id: 'overdue', title: HOME_TEXT.overdueTitle, rows: overdue, empty: HOME_TEXT.overdueEmpty },
    { id: 'upcoming', title: HOME_TEXT.upcomingTitle, rows: upcoming, empty: HOME_TEXT.upcomingEmpty },
  ];
  return (
    <>
      <h1 className="text-title font-semibold">{HOME_TEXT.title}</h1>
      {isError ? (
        <p role="alert" className="flex items-center gap-2 text-danger">
          {HOME_TEXT.loadError}
          <Button onClick={refetch}>{HOME_TEXT.retry}</Button>
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-4">
        {sections.map((s) => (
          <section key={s.id} aria-labelledby={`home-${s.id}`} className="flex min-w-0 flex-1 flex-col gap-2">
            <h2 id={`home-${s.id}`} className="font-semibold">
              {s.title}
            </h2>
            <DataTable columns={WORK_COLUMNS} rows={s.rows} rowKey={workRowKey} loading={isPending} error={isError} emptyText={isError ? HOME_TEXT.errorEmpty : s.empty} />
          </section>
        ))}
      </div>
    </>
  );
}

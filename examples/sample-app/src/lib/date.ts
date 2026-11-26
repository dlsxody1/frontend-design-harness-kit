// 날짜 표기는 이 함수 하나로 한다: YYYY-MM-DD (요일). 상대 표기("오늘", "3일 전")를 쓰지 않는다.
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${iso} (${DAYS[d.getDay()]})`;
}

export function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

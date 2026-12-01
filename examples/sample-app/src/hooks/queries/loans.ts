import { useQuery } from '@tanstack/react-query';
import { fetchLoans } from '../../api/loans';
import { LOAN_LIST_STALE_MS } from '../../constants/cache';

// 대여 쿼리 키 팩토리와 쿼리 훅(공용 state 층, A1). 반납 처리를 더하면 loanKeys.lists()만 무효화한다.
export const loanKeys = {
  all: ['loans'] as const,
  lists: () => [...loanKeys.all, 'list'] as const,
};

export function useLoansQuery() {
  return useQuery({
    queryKey: loanKeys.lists(),
    queryFn: ({ signal }) => fetchLoans(signal),
    staleTime: LOAN_LIST_STALE_MS,
  });
}

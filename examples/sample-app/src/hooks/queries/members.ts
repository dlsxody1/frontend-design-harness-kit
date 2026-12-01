import { useQuery } from '@tanstack/react-query';
import { fetchMembers } from '../../api/members';
import { MEMBER_LIST_STALE_MS } from '../../constants/cache';

// 회원 쿼리 키 팩토리와 쿼리 훅(공용 state 층, A1).
export const memberKeys = {
  all: ['members'] as const,
  lists: () => [...memberKeys.all, 'list'] as const,
};

export function useMembersQuery() {
  return useQuery({
    queryKey: memberKeys.lists(),
    queryFn: ({ signal }) => fetchMembers(signal),
    staleTime: MEMBER_LIST_STALE_MS,
  });
}

import { QueryClient } from '@tanstack/react-query';

// 서버 상태 캐시의 기본값(rules/performance.md F5). 쿼리마다 자료 종류에 맞는 staleTime을 따로 준다(features/*/constants.ts).
// 기본은 0이 아니라 짧은 값을 둬서, 화면을 오갈 때 같은 요청을 되풀이하지 않게 한다.
export const DEFAULT_STALE_MS = 10_000;
export const DEFAULT_GC_MS = 5 * 60_000;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: DEFAULT_STALE_MS, gcTime: DEFAULT_GC_MS, refetchOnWindowFocus: false, retry: 1 },
    },
  });
}

// main.tsx에서:
//   const queryClient = createQueryClient();
//   <QueryClientProvider client={queryClient}><App /></QueryClientProvider>

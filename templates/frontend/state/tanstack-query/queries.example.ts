import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

// 한 기능만 쓰는 자료는 src/features/<기능>/queries.ts, 둘 이상의 기능이 쓰는 자료는 src/hooks/queries/<자료>.ts(A1).
// 표본 앱 src/hooks/queries/books.ts가 실제로 돈 예다.
// - 키는 키 팩토리 하나로 만든다. 화면에 키 문자열을 쓰지 않는다.
// - 쿼리 함수는 api 층 함수를 부른다. 화면은 이 파일의 훅만 쓴다(A3).
// - 화면이 일부만 쓰면 select로 고른다(F1).
// - 바꾸기 뒤에는 키 팩토리로 좁게 무효화한다(F5).

interface Order {
  id: string;
  status: 'draft' | 'submitted';
}
interface OrderFilters {
  status: string;
}
declare function fetchOrders(filters: OrderFilters, signal?: AbortSignal): Promise<Order[]>; // src/api/orders.ts
declare function submitOrder(id: string): Promise<Order>; // src/api/orders.ts

const ORDER_LIST_STALE_MS = 30_000; // features/orders/constants.ts에 둔다

export const orderKeys = {
  all: ['orders'] as const,
  lists: () => [...orderKeys.all, 'list'] as const,
  list: (filters: OrderFilters) => [...orderKeys.lists(), filters] as const,
  detail: (id: string) => [...orderKeys.all, 'detail', id] as const,
};

// 키, 쿼리 함수, 캐시 기준을 한 곳에 둔다. 같은 자료를 쓰는 훅은 모두 이것을 펼쳐 쓴다(같은 키, 같은 캐시 한 벌, F5)
const ordersQuery = (filters: OrderFilters) =>
  queryOptions({
    queryKey: orderKeys.list(filters),
    queryFn: ({ signal }) => fetchOrders(filters, signal),
    staleTime: ORDER_LIST_STALE_MS,
  });

export function useOrdersQuery(filters: OrderFilters) {
  return useQuery(ordersQuery(filters));
}

// 건수만 쓰는 곳: select로 골라 목록이 바뀌어도 건수가 같으면 다시 그리지 않는다
export function useOrderCount(filters: OrderFilters) {
  return useQuery({ ...ordersQuery(filters), select: (orders) => orders.length });
}

export function useSubmitOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitOrder,
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order);
      return queryClient.invalidateQueries({ queryKey: orderKeys.lists() });
    },
  });
}

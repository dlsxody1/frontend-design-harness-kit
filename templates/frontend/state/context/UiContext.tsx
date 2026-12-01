import { createContext, type Dispatch, type ReactNode, use, useReducer } from 'react';

// 클라이언트 상태 라이브러리 없이 전역 UI 상태를 나르는 꼴(rules/architecture.md 라이브러리별 규약, Context).
// - 값과 바꾸는 함수(dispatch)를 다른 Context로 나눈다. 동작만 쓰는 부품은 값이 바뀌어도 다시 그리지 않는다.
// - 자주 바뀌는 값(입력 중인 글, 마우스 위치)은 Context에 두지 않는다(F1).
// - React Compiler가 꺼져 있으면 Provider의 value 객체를 useMemo로 감싼다(F2). 켜져 있으면 그대로 둔다.
interface UiState {
  navCollapsed: boolean;
  sidePanelOpen: boolean;
}

type UiAction = { type: 'toggleNav' } | { type: 'setSidePanel'; open: boolean };

const INITIAL: UiState = { navCollapsed: false, sidePanelOpen: false };

function uiReducer(state: UiState, action: UiAction): UiState {
  switch (action.type) {
    case 'toggleNav':
      return { ...state, navCollapsed: !state.navCollapsed };
    case 'setSidePanel':
      return { ...state, sidePanelOpen: action.open };
  }
}

const UiStateContext = createContext<UiState | null>(null);
const UiDispatchContext = createContext<Dispatch<UiAction> | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(uiReducer, INITIAL);
  return (
    <UiDispatchContext value={dispatch}>
      <UiStateContext value={state}>{children}</UiStateContext>
    </UiDispatchContext>
  );
}

export function useUiState(): UiState {
  const v = use(UiStateContext);
  if (!v) throw new Error('UiProvider 밖에서 useUiState를 불렀습니다.');
  return v;
}

export function useUiDispatch(): Dispatch<UiAction> {
  const v = use(UiDispatchContext);
  if (!v) throw new Error('UiProvider 밖에서 useUiDispatch를 불렀습니다.');
  return v;
}

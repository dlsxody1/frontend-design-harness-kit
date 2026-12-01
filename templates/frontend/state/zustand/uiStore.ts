import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

// 전역 UI 상태만 든다(rules/architecture.md A5). 서버 자료는 여기에 두지 않는다(서버 상태 라이브러리).
// - 상태와 동작(actions)을 나눈다. 동작 객체는 바뀌지 않으므로 구독해도 다시 그리지 않는다.
// - 구독은 선택자로 필요한 조각만. 스토어 전체를 구독하지 않는다(F1).
interface UiState {
  navCollapsed: boolean;
  sidePanelOpen: boolean;
  actions: {
    toggleNav: () => void;
    setSidePanel: (open: boolean) => void;
  };
}

const useUiStore = create<UiState>()((set) => ({
  navCollapsed: false,
  sidePanelOpen: false,
  actions: {
    toggleNav: () => set((s) => ({ navCollapsed: !s.navCollapsed })),
    setSidePanel: (open) => set({ sidePanelOpen: open }),
  },
}));

// 화면과 부품은 아래 훅만 쓴다(스토어 자체를 내보내지 않는다)
export const useNavCollapsed = () => useUiStore((s) => s.navCollapsed);
export const useSidePanelOpen = () => useUiStore((s) => s.sidePanelOpen);
export const useUiActions = () => useUiStore((s) => s.actions);

// 여러 값을 한 번에 고를 때는 useShallow(객체를 새로 만들어도 값이 같으면 다시 그리지 않는다)
export const useShellLayout = () => useUiStore(useShallow((s) => ({ navCollapsed: s.navCollapsed, sidePanelOpen: s.sidePanelOpen })));

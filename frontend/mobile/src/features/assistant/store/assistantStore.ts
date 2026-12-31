import { create } from 'zustand';

interface AssistantState {
  isOpen: boolean;
  contextStoreId?: number;
  openAssistant: (contextStoreId?: number) => void;
  closeAssistant: () => void;
  setContextStoreId: (contextStoreId?: number) => void;
}

export const useAssistantStore = create<AssistantState>((set) => ({
  isOpen: false,
  contextStoreId: undefined,
  openAssistant: (contextStoreId) =>
    set((state) => ({ isOpen: true, contextStoreId: contextStoreId ?? state.contextStoreId })),
  closeAssistant: () => set({ isOpen: false }),
  setContextStoreId: (contextStoreId) => set({ contextStoreId }),
}));

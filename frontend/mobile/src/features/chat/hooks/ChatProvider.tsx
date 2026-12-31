import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useSessionStore } from '@/core/auth/sessionStore';
import { ChatClient } from '../chatClient';
import { chatApi } from '../api/chatApi';
import { createChatConnection } from '../connection';

const Context = createContext<ChatClient | null>(null);
export function ChatProvider({ children }: { children: ReactNode }) {
  const session = useSessionStore((s) => s.session);
  const [client] = useState(
    () =>
      new ChatClient(chatApi, createChatConnection, () => {
        void useSessionStore.getState().signOut();
      }),
  );
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot);
  useEffect(() => {
    client.setForeground(
      AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
    );
    client.setSession(useSessionStore.getState().session);
    // Subscribe directly: immediately invalidate in-flight work/cache when account changes.
    const unsubscribe = useSessionStore.subscribe((s) => client.setSession(s.session));
    const listener = AppState.addEventListener('change', (state) =>
      client.setForeground(state === 'active'),
    );
    return () => {
      unsubscribe();
      listener.remove();
      client.dispose();
    };
  }, [client]);
  // Mount focused routes only after their account has been installed in the client.
  // On a cold deep link the child focus effect would otherwise run before this provider's effect.
  return (
    <Context.Provider value={client}>
      {client.matchesSession(session) ? children : null}
    </Context.Provider>
  );
}
export function useChat() {
  const client = useContext(Context);
  if (!client) throw new Error('ChatProvider missing');
  const state = useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot);
  return { client, state, unread: state.conversations.reduce((n, c) => n + c.unreadCount, 0) };
}

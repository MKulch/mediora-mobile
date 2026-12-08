// MM-7a (Л5): список розмов — лише в пам'яті (правило 400); завантаження після входу,
// при поверненні на передній план і жестом. Таймерів немає (реальний час — MM-7c).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { getConversations } from './messengerApi';
import { parseConversations, unreadChats, type Conversation } from './messengerCore';
import { loadShowWaiting, saveShowWaiting } from './waitingPref';

type MessengerContextValue = {
  conversations: Conversation[] | null;
  loading: boolean;
  error: string | null;
  unread: number;
  refresh(): Promise<void>;
  reloadQuiet(): Promise<void>;
  markReadLocal(id: number, upTo: number): void;
  showWaiting: boolean;
  setShowWaiting(v: boolean): void;
};

const MessengerContext = createContext<MessengerContextValue | null>(null);

export function MessengerProvider({ children }: { children: ReactNode }) {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedInRef = useRef(signedIn);
  const runRef = useRef(0);
  // MM-7c (Л6): налаштування телефона — читається раз, вихід зі входу його не стирає.
  const [showWaiting, setShowWaitingState] = useState(true);
  const touchedRef = useRef(false);

  useEffect(() => {
    let live = true;
    void loadShowWaiting().then((v) => { if (live && !touchedRef.current) setShowWaitingState(v); });
    return () => { live = false; };
  }, []);

  const setShowWaiting = useCallback((v: boolean) => {
    touchedRef.current = true;
    setShowWaitingState(v);
    void saveShowWaiting(v);
  }, []);

  // (в) Застосовується лише відповідь останнього запуску і лише поки signedIn.
  const load = useCallback(async (show: boolean) => {
    if (!signedInRef.current) return;
    const run = ++runRef.current;
    if (show) setLoading(true);
    try {
      const data = await session.authed((t) => getConversations(t));
      if (run !== runRef.current || !signedInRef.current) return;
      setConversations(parseConversations(data));
      setError(null);
    } catch (e) {
      // 401 / 426 обробляє authed; список лишається як був.
      if (run !== runRef.current || !signedInRef.current) return;
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      if (run === runRef.current) setLoading(false);
    }
  }, [session]);

  // (а) Вхід — завантажити; (г) вихід зі signedIn — стерти список і збій.
  useEffect(() => {
    signedInRef.current = signedIn;
    if (signedIn) {
      void load(true);
    } else {
      runRef.current += 1;
      setConversations(null);
      setError(null);
      setLoading(false);
    }
  }, [signedIn, load]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && signedInRef.current) void load(false);
    });
    return () => sub.remove();
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);
  // MM-7c (Л9): після надсилання — тихо, без індикатора «потягни, щоб оновити».
  const reloadQuiet = useCallback(() => load(false), [load]);
  // MM-7b (Л6): відкрита розмова прочитана — лічильник гасне одразу, курсор лише вперед.
  const markReadLocal = useCallback((id: number, upTo: number) => {
    setConversations((list) => {
      if (!list || !list.some((c) => c.id === id)) return list;
      return list.map((c) => (c.id === id
        ? { ...c, unread_count: 0, last_read_message_id: Math.max(c.last_read_message_id ?? upTo, upTo) }
        : c));
    });
  }, []);
  const value = useMemo<MessengerContextValue>(
    () => ({
      conversations, loading, error, unread: unreadChats(conversations ?? []), refresh, reloadQuiet, markReadLocal,
      showWaiting, setShowWaiting,
    }),
    [conversations, loading, error, refresh, reloadQuiet, markReadLocal, showWaiting, setShowWaiting],
  );
  return <MessengerContext.Provider value={value}>{children}</MessengerContext.Provider>;
}

export function useMessenger(): MessengerContextValue {
  const v = useContext(MessengerContext);
  if (!v) throw new Error('useMessenger поза MessengerProvider');
  return v;
}

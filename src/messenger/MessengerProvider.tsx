// MM-7a (Л5): список розмов — лише в пам'яті (правило 400); завантаження після входу,
// при поверненні на передній план і жестом; MM-7d — і за подіями потоку (useLiveStream).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError, apiBaseUrl } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { clearStale } from '../push/tray';
import { onLive } from './liveBus';
import { getConversations } from './messengerApi';
import { parseConversations, readLocal, unreadChats, type Conversation } from './messengerCore';
import { clearThreads } from './threadCache';
import { useLiveStream } from './useLiveStream';
import { loadShowWaiting, saveShowWaiting } from './waitingPref';

// MM-7d (Л9): події, після яких список тихо перечитується (не частіше одного разу на 500 мс).
const LIST_EVENTS = new Set(['message', 'message_unread', 'conversation_updated', 'participants_changed', 'conversation_removed', 'resync', 'push_read']);
const LIST_THROTTLE_MS = 500;
const EMPTY: ReadonlySet<number> = new Set();

type MessengerContextValue = {
  conversations: Conversation[] | null;
  loading: boolean;
  error: string | null;
  unread: number;
  refresh(): Promise<void>;
  reloadQuiet(): Promise<void>;
  markReadLocal(id: number, upTo: number, all?: boolean): void;
  mentioned: ReadonlySet<number>;
  showWaiting: boolean;
  setShowWaiting(v: boolean): void;
};

const MessengerContext = createContext<MessengerContextValue | null>(null);

export function MessengerProvider({ children }: { children: ReactNode }) {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const meId = state.kind === 'signedIn' ? state.user.id : null;
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [mentioned, setMentioned] = useState<ReadonlySet<number>>(EMPTY);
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
      const list = parseConversations(data);
      setConversations(list);
      setError(null);
      // MM-7d (Л9): «@ тебе» лише в розмов, що ще непрочитані; сповіщення прочитаних — зі шторки.
      setMentioned((s) => {
        if (s.size === 0) return s;
        const next = new Set([...s].filter((id) => list.some((c) => c.id === id && c.unread_count > 0)));
        return next.size === s.size ? s : next;
      });
      const lastRead = new Map<number, number>();
      for (const c of list) if (typeof c.last_read_message_id === 'number') lastRead.set(c.id, c.last_read_message_id);
      void clearStale(lastRead);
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
      clearThreads();
      setConversations(null);
      setError(null);
      setLoading(false);
      setMentioned(EMPTY);
    }
  }, [signedIn, load]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setActive(s === 'active');
      if (s === 'active' && signedInRef.current) void load(false);
    });
    return () => sub.remove();
  }, [load]);

  // MM-7d (Л8, Л9): потік подій — лише зі входом і на передньому плані.
  const ids = useMemo(() => (conversations ?? []).map((c) => c.id), [conversations]);
  useLiveStream(signedIn && active && apiBaseUrl() !== null, ids);

  const throttle = useRef<{ timer: ReturnType<typeof setTimeout> | null; last: number }>({ timer: null, last: 0 });
  const kick = useCallback(() => {
    const th = throttle.current;
    if (th.timer) return;
    const wait = Math.max(0, th.last + LIST_THROTTLE_MS - Date.now());
    th.timer = setTimeout(() => {
      th.timer = null;
      th.last = Date.now();
      void load(false);
    }, wait);
  }, [load]);

  useEffect(() => {
    if (!signedIn) return;
    const off = onLive((ev) => {
      const d = ev.data;
      const cid = typeof d.conversation_id === 'number' ? d.conversation_id : null;
      if (ev.type === 'message_unread' && d.mentions_you === true && cid !== null) {
        setMentioned((s) => (s.has(cid) ? s : new Set([...s, cid])));
      }
      if (ev.type === 'conversation_removed' && cid !== null) {
        setConversations((list) => (list && list.some((c) => c.id === cid) ? list.filter((c) => c.id !== cid) : list));
      }
      const mineRead = ev.type === 'read' && meId !== null && String(d.user_id) === meId;
      if (LIST_EVENTS.has(ev.type) || mineRead) kick();
    });
    const th = throttle.current;
    return () => {
      off();
      if (th.timer) clearTimeout(th.timer);
      th.timer = null;
    };
  }, [signedIn, meId, kick]);

  const refresh = useCallback(() => load(true), [load]);
  // MM-7c (Л9): після надсилання — тихо, без індикатора «потягни, щоб оновити».
  const reloadQuiet = useCallback(() => load(false), [load]);
  // MM-7b (Л6): відкрита розмова прочитана — лічильник гасне одразу, курсор лише вперед.
  // MM-7h4 (Л8): all = прочитано все завантажене; інакше лічильник і «@ тебе» лишаються (після виходу — від сервера).
  const markReadLocal = useCallback((id: number, upTo: number, all = true) => {
    setConversations((list) => {
      if (!list || !list.some((c) => c.id === id)) return list;
      return list.map((c) => (c.id === id ? readLocal(c, upTo, all) : c));
    });
    if (!all) return;
    setMentioned((s) => {
      if (!s.has(id)) return s;
      const next = new Set(s);
      next.delete(id);
      return next;
    });
  }, []);
  const value = useMemo<MessengerContextValue>(
    () => ({
      conversations, loading, error, unread: unreadChats(conversations ?? []), refresh, reloadQuiet, markReadLocal,
      mentioned, showWaiting, setShowWaiting,
    }),
    [conversations, loading, error, refresh, reloadQuiet, markReadLocal, mentioned, showWaiting, setShowWaiting],
  );
  return <MessengerContext.Provider value={value}>{children}</MessengerContext.Provider>;
}

export function useMessenger(): MessengerContextValue {
  const v = useContext(MessengerContext);
  if (!v) throw new Error('useMessenger поза MessengerProvider');
  return v;
}

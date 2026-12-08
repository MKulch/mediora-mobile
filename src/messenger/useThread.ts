// MM-7b (Л7б): нитка відкритої розмови — лише в пам'яті, поки змонтовано екран (правило 400).
// Перша сторінка, догрузка старіших за `before`, «прочитано» до найбільшого id (best-effort).
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { getMessages, markRead } from './messengerApi';
import { useMessenger } from './MessengerProvider';
import { maxId, mergeMessages, parsePage, type Message } from './threadCore';

type ThreadState = {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  messages: Message[];
  lastReadAtOpen: number | null;
  hasMore: boolean;
  loadingOlder: boolean;
};

const LOADING: ThreadState = { status: 'loading', error: null, messages: [], lastReadAtOpen: null, hasMore: false, loadingOlder: false };

export function useThread(id: number | null): ThreadState & { reload(): void; loadOlder(): void } {
  const { session } = useSession();
  const { markReadLocal } = useMessenger();
  const [state, setState] = useState<ThreadState>(LOADING);
  const stateRef = useRef(state);
  stateRef.current = state;
  // gen — покоління запитів: зміна id, «Спробувати ще» і розмонтування відкидають старі відповіді.
  const gen = useRef(0);
  const older = useRef(false);
  const marked = useRef<{ id: number | null; upTo: number }>({ id: null, upTo: 0 });

  // Позначити прочитаним до найбільшого id — лише вперед і лише для цієї розмови.
  const mark = useCallback((cid: number, messages: readonly Message[], lastRead: number | null) => {
    const top = maxId(messages);
    if (marked.current.id !== cid) marked.current = { id: cid, upTo: 0 };
    if (top === null || top <= (lastRead ?? 0) || top <= marked.current.upTo) return;
    marked.current.upTo = top;
    session.authed((t) => markRead(t, cid, top)).catch(() => {});
    markReadLocal(cid, top);
  }, [session, markReadLocal]);

  const reload = useCallback(() => {
    const g = ++gen.current;
    older.current = false;
    if (id === null) {
      setState({ ...LOADING, status: 'error', error: 'invalid_id' });
      return;
    }
    setState(LOADING);
    session.authed((t) => getMessages(t, id)).then((data) => {
      if (g !== gen.current) return;
      const p = parsePage(data);
      setState({ status: 'ready', error: null, messages: p.messages, lastReadAtOpen: p.lastReadId, hasMore: p.hasMore, loadingOlder: false });
      mark(id, p.messages, p.lastReadId);
    }, (e: unknown) => {
      if (g !== gen.current) return;
      setState({ ...LOADING, status: 'error', error: e instanceof ApiError ? e.code : 'unknown' });
    });
  }, [id, session, mark]);

  useEffect(() => {
    reload();
    return () => { gen.current += 1; };
  }, [reload]);

  const loadOlder = useCallback(() => {
    const cur = stateRef.current;
    if (id === null || cur.status !== 'ready' || !cur.hasMore || older.current || cur.messages.length === 0) return;
    older.current = true;
    const g = gen.current;
    const before = cur.messages[0].id;
    setState((s) => ({ ...s, loadingOlder: true }));
    session.authed((t) => getMessages(t, id, before)).then((data) => {
      if (g !== gen.current) return;
      older.current = false;
      const p = parsePage(data);
      const messages = mergeMessages(stateRef.current.messages, p.messages);
      setState((s) => ({ ...s, messages: mergeMessages(s.messages, p.messages), hasMore: p.hasMore, loadingOlder: false }));
      mark(id, messages, stateRef.current.lastReadAtOpen);
    }, () => {
      if (g !== gen.current) return;
      older.current = false;
      setState((s) => ({ ...s, loadingOlder: false }));
    });
  }, [id, session, mark]);

  return { ...state, reload, loadOlder };
}

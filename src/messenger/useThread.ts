// MM-7b (Л7б): нитка відкритої розмови — лише в пам'яті, поки змонтовано екран (правило 400).
// Перша сторінка, догрузка старіших за `before`, «прочитано» до найбільшого id (best-effort).
// MM-7c (Л9): надсилання з `client_key`; черга неотриманих — лише в пам'яті екрана; «Повторити» — той самий ключ,
// пауза ≥ 2 с; один ключ — один запит у польоті.
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { getMessages, markRead, sendMessage } from './messengerApi';
import { useMessenger } from './MessengerProvider';
import { failReason, retryWait, uuidV4, type Outgoing } from './sendCore';
import { maxId, mergeMessages, parseMessage, parsePage, type Message } from './threadCore';

type ThreadState = {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  messages: Message[];
  lastReadAtOpen: number | null;
  hasMore: boolean;
  loadingOlder: boolean;
};

const LOADING: ThreadState = { status: 'loading', error: null, messages: [], lastReadAtOpen: null, hasMore: false, loadingOlder: false };

type ThreadApi = {
  outgoing: Outgoing[];
  reload(): void;
  loadOlder(): void;
  send(text: string): void;
  retry(key: string): void;
  discard(key: string): void;
};

export function useThread(id: number | null): ThreadState & ThreadApi {
  const { session } = useSession();
  const { markReadLocal, reloadQuiet } = useMessenger();
  const [state, setState] = useState<ThreadState>(LOADING);
  const stateRef = useRef(state);
  stateRef.current = state;
  // gen — покоління запитів: зміна id, «Спробувати ще» і розмонтування відкидають старі відповіді.
  const gen = useRef(0);
  const older = useRef(false);
  const marked = useRef<{ id: number | null; upTo: number }>({ id: null, upTo: 0 });
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const outRef = useRef(outgoing);
  outRef.current = outgoing;
  const inflight = useRef(new Set<string>());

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

  // Інша розмова — черга попередньої зникає (відповіді відкидає gen).
  useEffect(() => {
    setOutgoing([]);
    inflight.current = new Set();
  }, [id]);

  const attempt = useCallback((key: string, body: string) => {
    if (id === null) return;
    const g = gen.current;
    inflight.current.add(key);
    session.authed((t) => sendMessage(t, id, body, key)).then((data) => {
      inflight.current.delete(key);
      if (g !== gen.current) return;
      const m = parseMessage(data);
      setOutgoing((list) => list.filter((o) => o.key !== key));
      if (m) {
        setState((s) => ({ ...s, messages: mergeMessages(s.messages, [m]) }));
        // Свій допис посуває курсор прочитаного на сервері (§5.11.7) — окремого POST /read не треба.
        if (marked.current.id !== id) marked.current = { id, upTo: 0 };
        marked.current.upTo = Math.max(marked.current.upTo, m.id);
        markReadLocal(id, m.id);
      }
      void reloadQuiet();
    }, (e: unknown) => {
      inflight.current.delete(key);
      if (g !== gen.current) return;
      const code = e instanceof ApiError ? e.code : 'unknown';
      const msg = e instanceof ApiError && e.message !== e.code ? e.message : null;
      // 401 / 426 обробляє authed.
      setOutgoing((list) => list.map((o) => (o.key === key ? { ...o, status: 'failed', reason: failReason(code, msg) } : o)));
    });
  }, [id, session, markReadLocal, reloadQuiet]);

  const send = useCallback((text: string) => {
    const body = text.trim();
    if (!body || id === null || stateRef.current.status !== 'ready') return;
    const key = uuidV4();
    setOutgoing((list) => [...list, { key, body, status: 'sending', reason: null, lastAttemptAt: Date.now() }]);
    attempt(key, body);
  }, [id, attempt]);

  const retry = useCallback((key: string) => {
    const o = outRef.current.find((x) => x.key === key);
    if (!o || o.status !== 'failed' || inflight.current.has(key)) return;
    const g = gen.current;
    inflight.current.add(key);
    setOutgoing((list) => list.map((x) => (x.key === key ? { ...x, status: 'sending', reason: null } : x)));
    setTimeout(() => {
      if (g !== gen.current) { inflight.current.delete(key); return; }
      setOutgoing((list) => list.map((x) => (x.key === key ? { ...x, lastAttemptAt: Date.now() } : x)));
      attempt(key, o.body);
    }, retryWait(o.lastAttemptAt, Date.now()));
  }, [attempt]);

  const discard = useCallback((key: string) => {
    if (inflight.current.has(key)) return;
    setOutgoing((list) => list.filter((x) => !(x.key === key && x.status === 'failed')));
  }, []);

  return { ...state, outgoing, reload, loadOlder, send, retry, discard };
}

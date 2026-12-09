// MM-8a (Л6): вкладка «Сповіщення» — лише в пам'яті (правило 400). Співробітник — «Для мене» (/attention, §5.12);
// зовнішній (§5.14.3) і запасний режим сервера (counts.write === false) — стрічка /notifications.
// ⛔ Зовнішній не кличе /attention* ніколи: кожен такий виклик — лише через attn() з гардом !external.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '../api/http';
import { isExternal } from '../auth/session';
import { useSession } from '../auth/SessionProvider';
import { onLive } from '../messenger/liveBus';
import {
  getAttention, getAttentionCounts, getFeed, getFeedUnread, postOpened, postRead, postReadAll, postReadBatch, postSeenBatch,
  FEED_LIMIT,
} from './notifyApi';
import {
  badgeOf, feedSeen, markFeedRead, markSeen, mode as pickMode, parseAttention, parseCounts, parseFeed, parseUnread, seenBatch,
  type Attention, type AttnRow, type Counts, type FeedItem, type Mode, type Unread,
} from './notifyCore';

// §5.12.2: GET /attention змінює стан на сервері — не частіше раз на 30 с, крім жесту; лічильник — так само.
const LIST_MS = 30000;
const COUNTS_MS = 30000;
// §5.12.4: пакет побаченого — не частіше раз на секунду.
const BATCH_MS = 1000;

type Ctx = {
  mode: Mode;
  badge: { count: number; dot: boolean };
  attention: Attention | null;
  feed: FeedItem[] | null;
  feedEnd: boolean;
  loading: boolean;
  error: string | null;
  refresh(): Promise<void>;
  setFocused(focused: boolean): void;
  noteVisible(rows: readonly AttnRow[]): void;
  noteFeedVisible(items: readonly FeedItem[]): void;
  opened(row: AttnRow): void;
  readOne(id: string): void;
  readAll(): void;
  loadMore(): void;
};

const NotificationsContext = createContext<Ctx | null>(null);

type Batch = { pending: Set<string>; sent: Set<string>; last: number; timer: ReturnType<typeof setTimeout> | null };

// 409 concurrent_update — повторити раз (§5.12.1).
async function retry409<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) return fn();
    throw e;
  }
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const external = state.kind === 'signedIn' && isExternal(state.user);
  const externalRef = useRef(external);
  externalRef.current = external;
  const signedInRef = useRef(signedIn);
  const [forbidden, setForbidden] = useState(false);
  const forbiddenRef = useRef(false);
  const [write, setWrite] = useState(true);
  const [counts, setCounts] = useState<Counts | Unread | null>(null);
  const [attention, setAttention] = useState<Attention | null>(null);
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [feedEnd, setFeedEnd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const epoch = useRef(0);
  const listRun = useRef(0);
  const countsRun = useRef(0);
  const lastList = useRef(0);
  const lastCounts = useRef(0);
  const focusedRef = useRef(false);
  const moreBusy = useRef(false);
  const seen = useRef<Batch>({ pending: new Set(), sent: new Set(), last: 0, timer: null });
  const feedRead = useRef<Batch>({ pending: new Set(), sent: new Set(), last: 0, timer: null });

  const m: Mode = forbidden ? 'feed' : pickMode(external, write);
  const modeRef = useRef(m);
  modeRef.current = m;

  // Єдиний шлях до /attention*: зовнішньому й після 403 forbidden — відмова без запиту.
  const attn = useCallback(<T,>(fn: (t: string) => Promise<T>): Promise<T> => {
    if (externalRef.current || forbiddenRef.current) return Promise.reject(new ApiError('external', 0));
    return session.authed(fn).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 403 && !externalRef.current) {
        forbiddenRef.current = true;
        setForbidden(true);
      }
      throw e;
    });
  }, [session]);

  // Лічильник: співробітник — /attention/counts (і write); стрічка — /notifications/unread-count.
  const loadCounts = useCallback(async (force: boolean) => {
    if (!signedInRef.current) return;
    if (!force && Date.now() - lastCounts.current < COUNTS_MS) return;
    lastCounts.current = Date.now();
    const run = ++countsRun.current;
    const ep = epoch.current;
    const fresh = () => run === countsRun.current && ep === epoch.current && signedInRef.current;
    try {
      if (!externalRef.current && !forbiddenRef.current) {
        const c = parseCounts(await attn((t) => getAttentionCounts(t)));
        if (!fresh()) return;
        setWrite(c.write);
        if (c.write) {
          setCounts(c);
          return;
        }
      }
      const u = parseUnread(await session.authed((t) => getFeedUnread(t)));
      if (fresh()) setCounts(u);
    } catch {
      // Збій лічильника — лишити показаний; 403 forbidden перемкне на стрічку (attn).
      if (fresh() && forbiddenRef.current) {
        lastCounts.current = 0;
        void loadCounts(true);
      }
    }
  }, [attn, session]);

  const loadList = useCallback(async (force: boolean) => {
    if (!signedInRef.current) return;
    if (!force && Date.now() - lastList.current < LIST_MS) return;
    lastList.current = Date.now();
    const run = ++listRun.current;
    const ep = epoch.current;
    const fresh = () => run === listRun.current && ep === epoch.current && signedInRef.current;
    if (force) setLoading(true);
    try {
      if (modeRef.current === 'attention') {
        const a = parseAttention(await attn((t) => getAttention(t)));
        if (!fresh()) return;
        setAttention(a);
      } else {
        const f = parseFeed(await session.authed((t) => getFeed(t)));
        if (!fresh()) return;
        setFeed(f.items);
        setFeedEnd(f.items.length < FEED_LIMIT);
      }
      setError(null);
    } catch (e) {
      if (!fresh()) return;
      if (forbiddenRef.current && modeRef.current === 'attention') return;
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      if (run === listRun.current) setLoading(false);
    }
  }, [attn, session]);

  // Вхід — лічильник; вихід і 401 — стерти все.
  useEffect(() => {
    signedInRef.current = signedIn;
    if (signedIn) {
      void loadCounts(true);
      return;
    }
    epoch.current += 1;
    lastList.current = 0;
    lastCounts.current = 0;
    forbiddenRef.current = false;
    setForbidden(false);
    setWrite(true);
    setCounts(null);
    setAttention(null);
    setFeed(null);
    setFeedEnd(false);
    setError(null);
    setLoading(false);
    seen.current.sent.clear();
    seen.current.pending.clear();
    feedRead.current.sent.clear();
    feedRead.current.pending.clear();
  }, [signedIn, loadCounts]);

  // Режим змінився (write: false чи 403) — список у новому режимі, якщо вкладка відкрита.
  useEffect(() => {
    if (!signedIn) return;
    lastList.current = 0;
    if (focusedRef.current) void loadList(false);
  }, [m, signedIn, loadList]);

  // Передній план — лічильник (≤ раз на 30 с); вкладка відкрита — і список (≤ раз на 30 с).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !signedInRef.current) return;
      void loadCounts(false);
      if (focusedRef.current) void loadList(false);
    });
    return () => sub.remove();
  }, [loadCounts, loadList]);

  // Тихий «розібрано» (§5.12.9) — лічильник (≤ раз на 30 с); прочитане тапом по пушу — одразу.
  useEffect(() => {
    if (!signedIn) return;
    return onLive((ev) => {
      if (ev.type === 'push_attention_read') void loadCounts(false);
      if (ev.type === 'notification_read_local') void loadCounts(true);
    });
  }, [signedIn, loadCounts]);

  const setFocused = useCallback((focused: boolean) => {
    focusedRef.current = focused;
    if (focused && signedInRef.current) void loadList(false);
  }, [loadList]);

  const refresh = useCallback(async () => {
    await Promise.all([loadList(true), loadCounts(true)]);
  }, [loadList, loadCounts]);

  // Пакети «побачено» (§5.12.4) і «прочитано» стрічки: ≤ 200, не частіше раз на секунду; лише на передньому плані.
  const flushSeen = useCallback(() => {
    const q = seen.current;
    q.timer = null;
    if (!signedInRef.current || externalRef.current || AppState.currentState !== 'active') return;
    const ids = [...q.pending].slice(0, 200);
    if (ids.length === 0) return;
    for (const id of ids) { q.pending.delete(id); q.sent.add(id); }
    q.last = Date.now();
    const ep = epoch.current;
    retry409(() => attn((t) => postSeenBatch(t, ids))).then(() => {
      if (ep !== epoch.current) return;
      const set = new Set(ids);
      setAttention((a) => (a ? markSeen(a, set) : a));
      void loadCounts(true);
    }, () => {
      // Збій — дозволити повтор при наступному показі.
      for (const id of ids) q.sent.delete(id);
    });
    if (q.pending.size > 0) q.timer = setTimeout(flushSeen, BATCH_MS);
  }, [attn, loadCounts]);

  const noteVisible = useCallback((rows: readonly AttnRow[]) => {
    if (externalRef.current || modeRef.current !== 'attention' || AppState.currentState !== 'active' || !focusedRef.current) return;
    const q = seen.current;
    const ids = seenBatch(rows, new Set([...q.sent, ...q.pending]));
    if (ids.length === 0) return;
    for (const id of ids) q.pending.add(id);
    if (q.timer) return;
    q.timer = setTimeout(flushSeen, Math.max(0, q.last + BATCH_MS - Date.now()));
  }, [flushSeen]);

  const flushFeed = useCallback(() => {
    const q = feedRead.current;
    q.timer = null;
    if (!signedInRef.current || AppState.currentState !== 'active') return;
    const ids = [...q.pending].slice(0, 200);
    if (ids.length === 0) return;
    for (const id of ids) { q.pending.delete(id); q.sent.add(id); }
    q.last = Date.now();
    const ep = epoch.current;
    retry409(() => session.authed((t) => postReadBatch(t, ids))).then(() => {
      if (ep !== epoch.current) return;
      const set = new Set(ids);
      const at = new Date().toISOString();
      setFeed((f) => (f ? markFeedRead(f, set, at) : f));
      void loadCounts(true);
    }, () => {
      for (const id of ids) q.sent.delete(id);
    });
    if (q.pending.size > 0) q.timer = setTimeout(flushFeed, BATCH_MS);
  }, [session, loadCounts]);

  const noteFeedVisible = useCallback((items: readonly FeedItem[]) => {
    if (modeRef.current !== 'feed' || AppState.currentState !== 'active' || !focusedRef.current) return;
    const q = feedRead.current;
    const ids = feedSeen(items, new Set([...q.sent, ...q.pending]));
    if (ids.length === 0) return;
    for (const id of ids) q.pending.add(id);
    if (q.timer) return;
    q.timer = setTimeout(flushFeed, Math.max(0, q.last + BATCH_MS - Date.now()));
  }, [flushFeed]);

  useEffect(() => () => {
    if (seen.current.timer) clearTimeout(seen.current.timer);
    if (feedRead.current.timer) clearTimeout(feedRead.current.timer);
  }, []);

  // Людина відкрила предмет з рядка (§5.12.4) — best-effort.
  const opened = useCallback((row: AttnRow) => {
    if (externalRef.current || row.subject_id === null) return;
    const sid = row.subject_id;
    retry409(() => attn((t) => postOpened(t, row.subject_type, sid))).then(() => { void loadCounts(true); }, () => {});
  }, [attn, loadCounts]);

  const readOne = useCallback((id: string) => {
    const ep = epoch.current;
    retry409(() => session.authed((t) => postRead(t, id))).then(() => {
      if (ep !== epoch.current) return;
      setFeed((f) => (f ? markFeedRead(f, new Set([id]), new Date().toISOString()) : f));
      void loadCounts(true);
    }, () => {});
  }, [session, loadCounts]);

  const readAll = useCallback(() => {
    const ep = epoch.current;
    retry409(() => session.authed((t) => postReadAll(t))).then(() => {
      if (ep !== epoch.current) return;
      setFeed((f) => (f ? markFeedRead(f, 'all', new Date().toISOString()) : f));
      void loadCounts(true);
    }, () => {});
  }, [session, loadCounts]);

  // Наступна сторінка стрічки: before = id останнього.
  const loadMore = useCallback(() => {
    const list = feed;
    if (modeRef.current !== 'feed' || moreBusy.current || feedEnd || !list || list.length === 0) return;
    moreBusy.current = true;
    const ep = epoch.current;
    const before = list[list.length - 1].id;
    session.authed((t) => getFeed(t, before)).then((raw) => {
      if (ep !== epoch.current) return;
      const f = parseFeed(raw);
      setFeed((cur) => {
        if (!cur) return cur;
        const have = new Set(cur.map((it) => it.id));
        return [...cur, ...f.items.filter((it) => !have.has(it.id))];
      });
      setFeedEnd(f.items.length < FEED_LIMIT);
    }, () => {}).finally(() => { moreBusy.current = false; });
  }, [feed, feedEnd, session]);

  const badge = useMemo(() => badgeOf(m, counts), [m, counts]);
  const value = useMemo<Ctx>(() => ({
    mode: m, badge, attention, feed, feedEnd, loading, error,
    refresh, setFocused, noteVisible, noteFeedVisible, opened, readOne, readAll, loadMore,
  }), [m, badge, attention, feed, feedEnd, loading, error, refresh, setFocused, noteVisible, noteFeedVisible, opened, readOne, readAll, loadMore]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): Ctx {
  const v = useContext(NotificationsContext);
  if (!v) throw new Error('useNotifications поза NotificationsProvider');
  return v;
}

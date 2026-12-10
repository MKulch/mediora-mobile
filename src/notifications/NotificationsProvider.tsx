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
  getAttention, getAttentionCounts, getAttentionPage, getFeed, getFeedUnread, postAck, postDone, postMute, postOpened, postRead,
  postReadAll, postReadBatch, postSeenBatch, postSnooze, postUnmute, postUnsnooze,
  FEED_LIMIT,
} from './notifyApi';
import {
  actionError, badgeOf, feedSeen, inTab, liveKind, markFeedRead, markSeen, mode as pickMode, parseAttention, parseCounts, parseFeed, parsePage,
  parseUnread, removeRow, seenBatch,
  type ActionKey, type ActivityItem, type Attention, type AttnRow, type Counts, type DoneRow, type FeedItem, type FeedSource, type FeedTab, type Mode,
  type Unread, type View,
} from './notifyCore';

// §5.12.2: GET /attention змінює стан на сервері — не частіше раз на 30 с, крім жесту; лічильник — так само.
const LIST_MS = 30000;
const COUNTS_MS = 30000;
// §5.12.4: пакет побаченого — не частіше раз на секунду.
const BATCH_MS = 1000;
// MM-8b (Л4): реальний час — лічильник за 500 мс, список — не частіше раз на 2 с (серія подій — один запит).
const LIVE_COUNTS_MS = 500;
const LIVE_LIST_MS = 2000;
// Смужка помилки дії — 3 с.
const ACTION_MSG_MS = 3000;

// MM-8c (Л3): «чи змінився лічильник» — як веб: loud / dot (стрічка — tier0 / tier1 / hasTier2).
const countsKeyOf = (v: Counts | Unread): string => ('loud' in v ? `${v.loud}|${v.dot}` : `${v.tier0}|${v.tier1}|${v.hasTier2}`);
// MM-8c (Л7): запит стрічки — поточна вкладка й чип.
const feedQuery = (tab: FeedTab, source: FeedSource, before?: string) => ({
  before, tab, source: source === 'work_items' ? 'work_items' as const : undefined,
});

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
  // MM-8b: вигляд «Актуальне · Розібране · Активність», дії рядка, «Позначити все прочитаним».
  view: View;
  setView(v: View): void;
  done: DoneRow[] | null;
  activity: ActivityItem[] | null;
  pageEnd: boolean;
  loadMorePage(): void;
  act(row: AttnRow, key: ActionKey, until?: string): void;
  markAllSeen(): void;
  actionMsg: string | null;
  // MM-8c (Л7): стрічка — вкладки «Важливі · Активність» і чипи «Усе · Завдання», як дзвіночок вебу.
  feedTab: FeedTab;
  feedSource: FeedSource;
  setFeedView(tab: FeedTab, source: FeedSource): void;
  feedCounts: { hasTier2: boolean; byTasks: { important: number; activity: number } | null };
};

const NotificationsContext = createContext<Ctx | null>(null);

type Batch = { pending: Set<string>; sent: Set<string>; last: number; timer: ReturnType<typeof setTimeout> | null };

// 409 concurrent_update — повторити раз (§5.12.1); інший 409 (has_obligations) — не повторювати.
async function retry409<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'concurrent_update') return fn();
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
  // MM-8b: вигляд і сторінки «Розібране» / «Активність» — лише в пам'яті.
  const [view, setViewState] = useState<View>('active');
  const viewRef = useRef<View>('active');
  const [done, setDone] = useState<DoneRow[] | null>(null);
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [pageEnd, setPageEnd] = useState(false);
  const pageNext = useRef<string | null>(null);
  const pageRun = useRef(0);
  const pageBusy = useRef(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const actionMsgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actBusy = useRef(new Set<string>());
  const attentionRef = useRef<Attention | null>(null);
  attentionRef.current = attention;
  // Реальний час: згортання серій і «застаріло» для наступного фокусу.
  const liveCountsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveListTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveListLast = useRef(0);
  const stale = useRef(false);
  // MM-8c (Л3): тихо заздалегідь — після першого лічильника; після лічильника з події — список, якщо лічильник змінився.
  const primed = useRef(false);
  const countsKey = useRef('');
  const liveAfter = useRef(false);
  // MM-8c (Л7): вкладка й чип стрічки; feedGen відкидає відповіді попередньої вкладки.
  const [feedTab, setFeedTab] = useState<FeedTab>('important');
  const [feedSource, setFeedSource] = useState<FeedSource>('all');
  const feedTabRef = useRef<FeedTab>('important');
  const feedSourceRef = useRef<FeedSource>('all');
  const feedGen = useRef(0);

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
    const t0 = Date.now();
    try {
      if (!externalRef.current && !forbiddenRef.current) {
        const c = parseCounts(await attn((t) => getAttentionCounts(t)));
        if (!fresh()) return;
        setWrite(c.write);
        if (c.write) {
          countsKey.current = countsKeyOf(c);
          setCounts(c);
          if (__DEV__) console.log(`[notify] лічильник ${Date.now() - t0} мс`);
          return;
        }
      }
      const u = parseUnread(await session.authed((t) => getFeedUnread(t)));
      if (!fresh()) return;
      countsKey.current = countsKeyOf(u);
      setCounts(u);
      if (__DEV__) console.log(`[notify] лічильник ${Date.now() - t0} мс`);
    } catch {
      // Збій лічильника — лишити показаний; 403 forbidden перемкне на стрічку (attn).
      if (fresh() && forbiddenRef.current) {
        lastCounts.current = 0;
        void loadCounts(true);
      }
    }
  }, [attn, session]);

  // quiet — тихе перечитування (після власної дії чи з реального часу), без індикатора жесту.
  const loadList = useCallback(async (force: boolean, quiet = false) => {
    if (!signedInRef.current) return;
    if (!force && Date.now() - lastList.current < LIST_MS) return;
    lastList.current = Date.now();
    stale.current = false;
    const run = ++listRun.current;
    const ep = epoch.current;
    const gen = feedGen.current;
    const fresh = () => run === listRun.current && ep === epoch.current && gen === feedGen.current && signedInRef.current;
    // Замір (Л2): «заздалегідь» — вкладка не відкрита; інакше людина чекає на екрані («жест»).
    const why = focusedRef.current ? 'жест' : 'заздалегідь';
    const t0 = Date.now();
    if (force && !quiet) setLoading(true);
    try {
      if (modeRef.current === 'attention') {
        const raw = await attn((t) => getAttention(t));
        const t1 = Date.now();
        const a = parseAttention(raw);
        const t2 = Date.now();
        if (!fresh()) return;
        setAttention(a);
        if (__DEV__) console.log(`[notify] список active ${Object.values(a).reduce((s, r) => s + r.length, 0)} рядків ${t1 - t0} мс · розбір ${t2 - t1} мс · ${why}`);
      } else {
        const tab = feedTabRef.current;
        const src = feedSourceRef.current;
        const raw = await session.authed((t) => getFeed(t, feedQuery(tab, src)));
        const t1 = Date.now();
        const f = parseFeed(raw);
        const t2 = Date.now();
        if (!fresh()) return;
        setFeed(f.items);
        setFeedEnd(f.items.length < FEED_LIMIT);
        if (__DEV__) console.log(`[notify] список feed ${tab}${src === 'work_items' ? ' завдання' : ''} ${f.items.length} рядків ${t1 - t0} мс · розбір ${t2 - t1} мс · ${why}`);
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
    viewRef.current = 'active';
    setViewState('active');
    setDone(null);
    setActivity(null);
    setPageEnd(false);
    pageNext.current = null;
    actBusy.current.clear();
    stale.current = false;
    setActionMsg(null);
    primed.current = false;
    countsKey.current = '';
    liveAfter.current = false;
    feedGen.current += 1;
    feedTabRef.current = 'important';
    feedSourceRef.current = 'all';
    setFeedTab('important');
    setFeedSource('all');
  }, [signedIn, loadCounts]);

  // MM-8c (Л3): після входу (перший успішний лічильник) — список тихо заздалегідь, незалежно від фокусу (межа 30 с діє).
  useEffect(() => {
    if (!signedIn || counts === null || primed.current) return;
    primed.current = true;
    void loadList(false, true);
  }, [signedIn, counts, loadList]);

  // Режим змінився (write: false чи 403) — список у новому режимі (тихо), якщо вкладка відкрита чи список уже тягнувся; вигляд — «Актуальне».
  useEffect(() => {
    if (!signedIn) return;
    lastList.current = 0;
    viewRef.current = 'active';
    setViewState('active');
    if (focusedRef.current || primed.current) void loadList(false, true);
  }, [m, signedIn, loadList]);

  // Передній план — лічильник (≤ раз на 30 с) і список тихо заздалегідь, незалежно від фокусу (≤ раз на 30 с;
  // «застаріло» перечитує одразу лише відкрита вкладка).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !signedInRef.current) return;
      void loadCounts(false);
      if (viewRef.current === 'active') void loadList(stale.current && focusedRef.current, true);
    });
    return () => sub.remove();
  }, [loadCounts, loadList]);

  // Реальний час: список (секції «Для мене» чи перша сторінка стрічки) — не частіше раз на 2 с, серія — один запит;
  // MM-8c: і коли вкладка не у фокусі (тихо заздалегідь, як веб); інший вигляд «Для мене» — лише «застаріло».
  const liveList = useCallback(() => {
    if (liveListTimer.current) return;
    liveListTimer.current = setTimeout(() => {
      liveListTimer.current = null;
      liveListLast.current = Date.now();
      if (modeRef.current === 'attention' && viewRef.current !== 'active') {
        stale.current = true;
        return;
      }
      void loadList(true, true);
    }, Math.max(0, liveListLast.current + LIVE_LIST_MS - Date.now()));
  }, [loadList]);

  // Реальний час: лічильник — один запит на серію за 500 мс; якщо подія просила список (liveAfter) — список,
  // коли лічильник змінився (як веб), інакше «застаріло» до наступного фокусу.
  const liveCounts = useCallback(() => {
    if (liveCountsTimer.current) return;
    liveCountsTimer.current = setTimeout(() => {
      liveCountsTimer.current = null;
      const before = countsKey.current;
      void loadCounts(true).then(() => {
        if (!liveAfter.current) return;
        liveAfter.current = false;
        if (countsKey.current !== before) liveList();
        else stale.current = true;
      });
    }, LIVE_COUNTS_MS);
  }, [loadCounts, liveList]);

  // Тихий «розібрано» (§5.12.9) — лічильник (≤ раз на 30 с); прочитане тапом по пушу — одразу.
  // MM-8b: потік /events — notification → лічильник і список у фокусі; attention_changed → секції (зовнішньому не приходить).
  // MM-8c (Л3): поза фокусом notification → список, якщо лічильник змінився; attention_changed → секції тихо й поза фокусом.
  useEffect(() => {
    if (!signedIn) return;
    return onLive((ev) => {
      if (ev.type === 'push_attention_read') void loadCounts(false);
      if (ev.type === 'notification_read_local') void loadCounts(true);
      const kind = liveKind(ev);
      if (kind === 'counts') {
        if (focusedRef.current && (modeRef.current === 'feed' || viewRef.current === 'active')) liveList();
        else liveAfter.current = true;
        liveCounts();
      } else if (kind === 'sections' && !externalRef.current && modeRef.current === 'attention') {
        liveCounts();
        liveList();
      }
    });
  }, [signedIn, loadCounts, liveCounts, liveList]);

  useEffect(() => () => {
    if (liveCountsTimer.current) clearTimeout(liveCountsTimer.current);
    if (liveListTimer.current) clearTimeout(liveListTimer.current);
    if (actionMsgTimer.current) clearTimeout(actionMsgTimer.current);
  }, []);

  // MM-8c (Л7): вкладка / чип стрічки — з нуля (перша сторінка), відповіді попередньої вкладки відкидаються.
  const setFeedView = useCallback((tab: FeedTab, source: FeedSource) => {
    if (modeRef.current !== 'feed' || !signedInRef.current) return;
    if (tab === feedTabRef.current && source === feedSourceRef.current) return;
    feedTabRef.current = tab;
    feedSourceRef.current = source;
    setFeedTab(tab);
    setFeedSource(source);
    feedGen.current += 1;
    moreBusy.current = false;
    setFeed(null);
    setFeedEnd(false);
    setError(null);
    void loadList(true, true);
  }, [loadList]);

  // «Застаріло» (подія, поки вкладка закрита чи інший вигляд) — при фокусі перечитати одразу, тихо.
  // MM-8c (Л7): стрічка — кожен фокус «Важливі» + «Усе», як дзвіночок вебу (вибір між відкриттями не пам'ятається).
  const setFocused = useCallback((focused: boolean) => {
    focusedRef.current = focused;
    if (!focused || !signedInRef.current) return;
    if (modeRef.current === 'feed' && (feedTabRef.current !== 'important' || feedSourceRef.current !== 'all')) {
      setFeedView('important', 'all');
      return;
    }
    if (viewRef.current === 'active') void loadList(stale.current, stale.current);
  }, [loadList, setFeedView]);

  // «Розібране» / «Активність»: перша сторінка (before не задано) чи наступна за next; без 30-секундної межі — стан не міняють.
  const loadPage = useCallback((v: 'done' | 'activity', more: boolean) => {
    if (!signedInRef.current || externalRef.current || modeRef.current !== 'attention') return Promise.resolve();
    if (more && (pageBusy.current || pageNext.current === null)) return Promise.resolve();
    const before = more ? pageNext.current ?? undefined : undefined;
    const run = ++pageRun.current;
    const ep = epoch.current;
    pageBusy.current = true;
    const t0 = Date.now();
    return attn((t) => getAttentionPage(t, v, before)).then((raw) => {
      if (run !== pageRun.current || ep !== epoch.current || viewRef.current !== v) return;
      if (v === 'done') {
        const p = parsePage(raw, 'done');
        if (__DEV__) console.log(`[notify] сторінка done ${p.items.length} ${Date.now() - t0} мс`);
        pageNext.current = p.next;
        setDone((cur) => {
          if (!more || !cur) return p.items;
          const have = new Set(cur.map((r) => r.id));
          return [...cur, ...p.items.filter((r) => !have.has(r.id))];
        });
      } else {
        const p = parsePage(raw, 'activity');
        if (__DEV__) console.log(`[notify] сторінка activity ${p.items.length} ${Date.now() - t0} мс`);
        pageNext.current = p.next;
        setActivity((cur) => {
          if (!more || !cur) return p.items;
          const have = new Set(cur.map((r) => r.key));
          return [...cur, ...p.items.filter((r) => !have.has(r.key))];
        });
      }
      setPageEnd(pageNext.current === null);
      setError(null);
    }, (e: unknown) => {
      if (run !== pageRun.current || ep !== epoch.current) return;
      setError(e instanceof ApiError ? e.code : 'unknown');
      if (!more) {
        if (v === 'done') setDone((cur) => cur ?? []);
        else setActivity((cur) => cur ?? []);
      }
    }).finally(() => {
      if (run === pageRun.current) pageBusy.current = false;
    });
  }, [attn]);

  const setView = useCallback((v: View) => {
    if (externalRef.current || modeRef.current !== 'attention' || v === viewRef.current) return;
    viewRef.current = v;
    setViewState(v);
    setError(null);
    pageNext.current = null;
    setPageEnd(false);
    if (v === 'active') {
      setDone(null);
      setActivity(null);
      pageRun.current += 1;
      pageBusy.current = false;
      void loadList(stale.current, stale.current);
      return;
    }
    setDone(null);
    setActivity(null);
    pageBusy.current = false;
    void loadPage(v, false);
  }, [loadList, loadPage]);

  const loadMorePage = useCallback(() => {
    const v = viewRef.current;
    if (v === 'active') return;
    void loadPage(v, true);
  }, [loadPage]);

  const refresh = useCallback(async () => {
    const v = viewRef.current;
    if (modeRef.current === 'attention' && v !== 'active') {
      setLoading(true);
      try {
        await Promise.all([loadPage(v, false), loadCounts(true)]);
      } finally {
        setLoading(false);
      }
      return;
    }
    await Promise.all([loadList(true), loadCounts(true)]);
  }, [loadList, loadCounts, loadPage]);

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
    const t0 = Date.now();
    retry409(() => attn((t) => postSeenBatch(t, ids))).then(() => {
      if (__DEV__) console.log(`[notify] побачено ${ids.length} ${Date.now() - t0} мс`);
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

  const showActionMsg = useCallback((text: string) => {
    if (actionMsgTimer.current) clearTimeout(actionMsgTimer.current);
    setActionMsg(text);
    actionMsgTimer.current = setTimeout(() => {
      actionMsgTimer.current = null;
      setActionMsg(null);
    }, ACTION_MSG_MS);
  }, []);

  // MM-8b (Л4): дія рядка — лише за дією людини (аркуш, свайп), лише через attn (гард !external) і retry409.
  // «Готово» / «Зрозуміло» — рядок зникає одразу; відмова — повернути як було й показати текст.
  const act = useCallback((row: AttnRow, key: ActionKey, until?: string) => {
    if (externalRef.current || modeRef.current !== 'attention' || key === 'open') return;
    if (actBusy.current.has(row.id)) return;
    const id = row.id;
    const sid = row.subject_id;
    let call: (() => Promise<unknown>) | null = null;
    if (key === 'done') call = () => attn((t) => postDone(t, id));
    else if (key === 'ack') call = () => attn((t) => postAck(t, id));
    else if ((key === 'snooze' || key === 'resnooze') && until) call = () => attn((t) => postSnooze(t, id, until));
    else if (key === 'unsnooze') call = () => attn((t) => postUnsnooze(t, id));
    else if (key === 'mute' && sid !== null) call = () => attn((t) => postMute(t, row.subject_type, sid));
    else if (key === 'unmute' && sid !== null) call = () => attn((t) => postUnmute(t, row.subject_type, sid));
    if (!call) return;
    actBusy.current.add(id);
    const ep = epoch.current;
    const before = attentionRef.current;
    const optimistic = (key === 'done' || key === 'ack') && before ? removeRow(before, id) : null;
    if (optimistic) setAttention(optimistic);
    retry409(call).then(() => {
      if (ep !== epoch.current) return;
      void loadList(true, true);
      void loadCounts(true);
    }, (e: unknown) => {
      if (ep !== epoch.current) return;
      if (optimistic) setAttention((cur) => (cur === optimistic ? before : cur));
      showActionMsg(e instanceof ApiError ? actionError(e.code, e.status) : actionError(null, null));
    }).finally(() => { actBusy.current.delete(id); });
  }, [attn, loadList, loadCounts, showActionMsg]);

  // «Позначити все прочитаним» — непобачене «Чекають» і «Нове» тим самим seen-batch (≤ 200, ≥ 1 с).
  const markAllSeen = useCallback(() => {
    const a = attentionRef.current;
    if (externalRef.current || modeRef.current !== 'attention' || !a) return;
    const q = seen.current;
    let added = 0;
    for (const r of [...a.waiting, ...a.fresh]) {
      if (r.seen !== false || q.sent.has(r.id) || q.pending.has(r.id)) continue;
      q.pending.add(r.id);
      added++;
    }
    if (added === 0 || q.timer) return;
    q.timer = setTimeout(flushSeen, Math.max(0, q.last + BATCH_MS - Date.now()));
  }, [flushSeen]);

  const readOne = useCallback((id: string) => {
    const ep = epoch.current;
    retry409(() => session.authed((t) => postRead(t, id))).then(() => {
      if (ep !== epoch.current) return;
      setFeed((f) => (f ? markFeedRead(f, new Set([id]), new Date().toISOString()) : f));
      void loadCounts(true);
    }, () => {});
  }, [session, loadCounts]);

  // MM-8c (Л7): «Прочитати все» — поточна вкладка (і чип «Завдання»); локально гасить лише рядки цієї вкладки.
  const readAll = useCallback(() => {
    const ep = epoch.current;
    const gen = feedGen.current;
    const tab = feedTabRef.current;
    const src = feedSourceRef.current;
    retry409(() => session.authed((t) => postReadAll(t, tab, src === 'work_items' ? 'work_items' : undefined))).then(() => {
      if (ep !== epoch.current) return;
      if (gen === feedGen.current) {
        const at = new Date().toISOString();
        setFeed((f) => (f ? markFeedRead(f, new Set(f.filter((it) => inTab(it, tab)).map((it) => it.id)), at) : f));
      }
      void loadCounts(true);
    }, () => {});
  }, [session, loadCounts]);

  // Наступна сторінка стрічки: before = id останнього; вкладка й чип — поточні.
  const loadMore = useCallback(() => {
    const list = feed;
    if (modeRef.current !== 'feed' || moreBusy.current || feedEnd || !list || list.length === 0) return;
    moreBusy.current = true;
    const ep = epoch.current;
    const gen = feedGen.current;
    const before = list[list.length - 1].id;
    const q = feedQuery(feedTabRef.current, feedSourceRef.current, before);
    session.authed((t) => getFeed(t, q)).then((raw) => {
      if (ep !== epoch.current || gen !== feedGen.current) return;
      const f = parseFeed(raw);
      setFeed((cur) => {
        if (!cur) return cur;
        const have = new Set(cur.map((it) => it.id));
        return [...cur, ...f.items.filter((it) => !have.has(it.id))];
      });
      setFeedEnd(f.items.length < FEED_LIMIT);
    }, () => {}).finally(() => { if (gen === feedGen.current) moreBusy.current = false; });
  }, [feed, feedEnd, session]);

  const badge = useMemo(() => badgeOf(m, counts), [m, counts]);
  const feedCounts = useMemo(
    () => (counts && 'tier0' in counts ? { hasTier2: counts.hasTier2, byTasks: counts.byTasks } : { hasTier2: false, byTasks: null }),
    [counts],
  );
  const value = useMemo<Ctx>(() => ({
    mode: m, badge, attention, feed, feedEnd, loading, error,
    refresh, setFocused, noteVisible, noteFeedVisible, opened, readOne, readAll, loadMore,
    view, setView, done, activity, pageEnd, loadMorePage, act, markAllSeen, actionMsg,
    feedTab, feedSource, setFeedView, feedCounts,
  }), [m, badge, attention, feed, feedEnd, loading, error, refresh, setFocused, noteVisible, noteFeedVisible, opened, readOne, readAll, loadMore,
    view, setView, done, activity, pageEnd, loadMorePage, act, markAllSeen, actionMsg, feedTab, feedSource, setFeedView, feedCounts]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): Ctx {
  const v = useContext(NotificationsContext);
  if (!v) throw new Error('useNotifications поза NotificationsProvider');
  return v;
}

// MM-6 (Л5): пуші Медіори — показ, канал Android, дозвіл, реєстрація пристрою (§5.9), тап (§5.10).
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { request } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { purgeFileCache } from '../media/fileShare';
import { registerDevice } from './devicesApi';
import { emitLive } from '../messenger/liveBus';
import { attentionReadPush, bannerFor, hideForOpenChat, isExpoPushToken, isSilentPush, pushTap, readPush, type PushBannerKind, type PushPermission } from './pushCore';
import { PUSH_AVAILABLE, dismissAttention, dismissChat, getOpenChat } from './tray';

// MM-8a (Л3): POST /notifications/:id/read (§5.12.7) — тап по пушу сповіщення.
function readNotification(token: string, id: string): Promise<unknown> {
  return request('/api/mediora/notifications/' + encodeURIComponent(id) + '/read', { method: 'POST', token });
}

// (б) Expo Go і web — пуші недоступні (PUSH_AVAILABLE — у tray.ts, MM-7d): жодних викликів дозволу, каналу, токена.

// (а) Показ при відкритому застосунку: тихий «прочитано» — нічого; решта — банер, список і звук.
if (PUSH_AVAILABLE) {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const data = n.request.content.data;
      // MM-7g2 (Л3): розмова відкрита на екрані — без банера.
      const show = !isSilentPush(data) && !hideForOpenChat(data, getOpenChat());
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

// (в) Канал 'default' (= default_notification_channel_id з плагіна) — раз за запуск, до дозволу й токена.
let channelPromise: Promise<void> | null = null;
function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelPromise ??= Notifications.setNotificationChannelAsync('default', {
    name: 'Сповіщення',
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: '#5e6ad2',
  }).then(() => undefined, () => { channelPromise = null; });
  return channelPromise;
}

function toPermission(p: { status: string; canAskAgain: boolean }): PushPermission {
  const s = String(p.status);
  return { status: s === 'granted' || s === 'denied' ? s : 'undetermined', canAskAgain: p.canAskAgain };
}

export type PushContextValue = {
  banner: PushBannerKind;
  enable(): Promise<void>;
  openSettings(): void;
  dismiss(): void;
};

type RouteContextValue = { pendingRoute: string | null; consumeRoute(): void };

const PushContext = createContext<PushContextValue | null>(null);
const RouteContext = createContext<RouteContextValue | null>(null);

export function PushProvider({ children }: { children: ReactNode }) {
  const { state, session } = useSession();
  const signedIn = state.kind === 'signedIn';
  const [perm, setPerm] = useState<PushPermission | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [loginEpoch, setLoginEpoch] = useState(0);
  const [pendingRoute, setPendingRoute] = useState<string | null>(null);
  const [pendingRead, setPendingRead] = useState<string | null>(null);
  const signedInRef = useRef(signedIn);
  const epochRef = useRef(0);
  const registeredRef = useRef<string | null>(null);

  // (г) Дозвіл — на старті й при поверненні на передній план.
  const readPermission = useCallback(async () => {
    if (!PUSH_AVAILABLE) return;
    try {
      await ensureChannel();
      setPerm(toPermission(await Notifications.getPermissionsAsync()));
    } catch { /* тихо */ }
  }, []);

  useEffect(() => {
    void readPermission();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void readPermission(); });
    return () => sub.remove();
  }, [readPermission]);

  // (д) Реєстрація — раз на пару «вхід у цьому запуску + Expo-токен»; помилка — тихо, без повтору.
  const register = useCallback(async () => {
    if (!PUSH_AVAILABLE || !signedInRef.current) return;
    const epoch = epochRef.current;
    try {
      await ensureChannel();
      const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
      if (typeof projectId !== 'string') return;
      const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
      if (!isExpoPushToken(data)) return;
      const key = `${epoch}|${data}`;
      if (!signedInRef.current || epochRef.current !== epoch || registeredRef.current === key) return;
      registeredRef.current = key;
      await session.authed((t) => registerDevice(t, data));
    } catch { /* 401 / 426 обробляє authed; решта — тихо */ }
  }, [session]);

  // Вхід → нова пара; (є) вихід із signedIn у будь-який інший стан — шторку очистити.
  useEffect(() => {
    const was = signedInRef.current;
    signedInRef.current = signedIn;
    if (signedIn && (!was || epochRef.current === 0)) {
      epochRef.current += 1;
      setLoginEpoch(epochRef.current);
    }
    if (!signedIn && was && PUSH_AVAILABLE) Notifications.dismissAllNotificationsAsync().catch(() => {});
    if (!signedIn && was) void purgeFileCache();
  }, [signedIn]);

  const granted = perm?.status === 'granted';
  useEffect(() => {
    if (signedIn && granted && loginEpoch > 0) void register();
  }, [signedIn, granted, loginEpoch, register]);

  useEffect(() => {
    if (!PUSH_AVAILABLE) return;
    const sub = Notifications.addPushTokenListener(() => { void register(); });
    return () => sub.remove();
  }, [register]);

  // MM-7d (Л10): тихий «прочитано» на передньому плані — прибрати сповіщення розмови зі шторки; повтор безпечний.
  // MM-8a (Л3): тихий «розібрано» (§5.12.9) — прибрати сповіщення цих рядків «Для мене» і дати знати провайдеру сповіщень.
  useEffect(() => {
    if (!PUSH_AVAILABLE) return;
    const sub = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data;
      const a = attentionReadPush(data);
      if (a) {
        void dismissAttention(a);
        emitLive({ type: 'push_attention_read', data: { attention_item_ids: a } });
        return;
      }
      const r = readPush(data);
      if (!r) return;
      void dismissChat(r.conversationId, r.upTo);
      emitLive({ type: 'push_read', data: { conversation_id: r.conversationId, up_to_message_id: r.upTo } });
    });
    return () => sub.remove();
  }, []);

  // (е) Тап: холодний старт і слухач; перехід — у PushRouteHandler, коли стек змонтовано.
  // MM-8a (Л3): notification_id — спершу прочитати (після входу, best-effort), далі маршрут.
  useEffect(() => {
    if (!PUSH_AVAILABLE) return;
    const take = (r: Notifications.NotificationResponse | null) => {
      if (!r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const tap = pushTap(r.notification.request.content.data);
      if (tap.readId) setPendingRead(tap.readId);
      if (tap.route) setPendingRoute(tap.route);
    };
    take(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, []);

  // Тап без входу — нічого: людина бачить вхід.
  useEffect(() => {
    if (state.kind === 'signedOut' && (pendingRoute !== null || pendingRead !== null)) {
      setPendingRoute(null);
      setPendingRead(null);
      if (PUSH_AVAILABLE) Notifications.clearLastNotificationResponse();
    }
  }, [state.kind, pendingRoute, pendingRead]);

  // MM-8a (Л3): прочитати сповіщення тапнутого пушу — лише зі входом; збій — тихо, без повтору.
  useEffect(() => {
    if (!signedIn || pendingRead === null) return;
    const id = pendingRead;
    setPendingRead(null);
    session.authed((t) => readNotification(t, id)).catch(() => {});
  }, [signedIn, pendingRead, session]);

  const consumeRoute = useCallback(() => {
    setPendingRoute(null);
    if (PUSH_AVAILABLE) Notifications.clearLastNotificationResponse();
  }, []);

  // (ж) Картка дозволу.
  const enable = useCallback(async () => {
    if (!PUSH_AVAILABLE) return;
    try {
      await ensureChannel();
      setPerm(toPermission(await Notifications.requestPermissionsAsync()));
    } catch { /* тихо */ }
  }, []);
  const openSettings = useCallback(() => { void Linking.openSettings().catch(() => {}); }, []);
  const dismiss = useCallback(() => setDismissed(true), []);

  const banner = bannerFor(PUSH_AVAILABLE ? perm : null, dismissed);
  const value = useMemo<PushContextValue>(
    () => ({ banner, enable, openSettings, dismiss }),
    [banner, enable, openSettings, dismiss],
  );
  const routeValue = useMemo<RouteContextValue>(() => ({ pendingRoute, consumeRoute }), [pendingRoute, consumeRoute]);
  return (
    <PushContext.Provider value={value}>
      <RouteContext.Provider value={routeValue}>{children}</RouteContext.Provider>
    </PushContext.Provider>
  );
}

export function usePush(): PushContextValue {
  const v = useContext(PushContext);
  if (!v) throw new Error('usePush поза PushProvider');
  return v;
}

// Рендериться поруч зі стеком лише у стані signedIn: відкладений тап виконується, щойно стек змонтовано.
export function PushRouteHandler() {
  const ctx = useContext(RouteContext);
  const navKey = useRootNavigationState()?.key;
  const route = ctx?.pendingRoute ?? null;
  useEffect(() => {
    if (!ctx || route === null || !navKey) return;
    router.navigate(route);
    ctx.consumeRoute();
  }, [ctx, route, navKey]);
  return null;
}

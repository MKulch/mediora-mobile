// MM-7d (Л8): рівно один потік подій GET /api/mediora/events (§5.11.4) — лише поки enabled (вхід, передній
// план, є адреса Медіори). Після кожного conn — підписка на всі розмови пачками по 300; обрив — пауза backoffMs
// і знову; 401 / 426 обробляє session.authed — потік не відновлюється. Токен — лише в заголовках authHeaders.
import Constants from 'expo-constants';
import { fetch } from 'expo/fetch';
import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { appPlatform, parseErrorBody } from '../api/headers';
import { ApiError, apiBaseUrl } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { authHeaders } from '../media/imageSource';
import { emitLive } from './liveBus';
import { subscribeBatch } from './messengerApi';
import { backoffMs, chunk, parseConn, parseEnvelope, sseParser, utf8Decoder } from './sseCore';

const EVENTS_PATH = '/api/mediora/events';
const BATCH = 300;

type Conn = { connId: string; subscribed: Set<number>; ctrl: AbortController };

function failStatus(e: unknown): number | null {
  if (e instanceof ApiError) return e.status;
  const s = typeof e === 'object' && e !== null ? (e as { status?: unknown }).status : undefined;
  return typeof s === 'number' ? s : null;
}

function connGone(data: unknown): boolean {
  const skipped = typeof data === 'object' && data !== null ? (data as { skipped?: unknown }).skipped : undefined;
  return Array.isArray(skipped) && skipped.some((s) => typeof s === 'object' && s !== null && (s as { reason?: unknown }).reason === 'conn_gone');
}

export function useLiveStream(enabled: boolean, conversationIds: readonly number[]): void {
  const { session } = useSession();
  const idsRef = useRef(conversationIds);
  idsRef.current = conversationIds;
  const connRef = useRef<Conn | null>(null);
  const everConnected = useRef(false);

  // Підписати ще не підписані id тим самим conn_id; conn_gone — закрити, далі — реконект.
  const subscribe = useCallback(async (conn: Conn, ids: readonly number[]) => {
    const fresh = ids.filter((id) => !conn.subscribed.has(id));
    for (const id of fresh) conn.subscribed.add(id);
    for (const part of chunk(fresh, BATCH)) {
      if (connRef.current !== conn) return;
      try {
        const res = await session.authed((t) => subscribeBatch(t, conn.connId, part));
        if (connGone(res)) { conn.ctrl.abort(); return; }
      } catch {
        for (const id of part) conn.subscribed.delete(id);
      }
    }
  }, [session]);

  useEffect(() => {
    if (!enabled) return;
    const base = apiBaseUrl();
    const platform = appPlatform(Platform.OS);
    if (!base || !platform) return;
    const version = Constants.expoConfig?.version ?? '0.0.0';
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let current: AbortController | null = null;

    const onConn = (connId: string, ctrl: AbortController) => {
      attempt = 0;
      const conn: Conn = { connId, subscribed: new Set(), ctrl };
      connRef.current = conn;
      const resync = everConnected.current;
      everConnected.current = true;
      void subscribe(conn, idsRef.current).then(() => {
        // Пропущене за час обриву дочитує since (§5.11.5).
        if (resync && !stopped && connRef.current === conn) emitLive({ type: 'resync', data: {} });
      });
    };

    const open = async () => {
      if (stopped || current) return;
      const ctrl = new AbortController();
      current = ctrl;
      let fatal = false;
      try {
        await session.authed(async (t) => {
          const res = await fetch(base + EVENTS_PATH, {
            method: 'GET',
            headers: { ...authHeaders(t, version, platform), Accept: 'text/event-stream' },
            credentials: 'omit',
            signal: ctrl.signal,
          });
          if (!res.ok) {
            const data: unknown = await res.json().catch(() => null);
            const eb = parseErrorBody(res.status, data);
            throw new ApiError(eb.code, res.status, eb.message, undefined, eb.minVersion);
          }
          if (!res.body) throw new ApiError('network', 0);
          const reader = res.body.getReader();
          const decoder = utf8Decoder();
          const parser = sseParser((f) => {
            if (stopped || ctrl.signal.aborted) return;
            if (f.event === 'conn') {
              const connId = parseConn(f.data);
              if (connId) onConn(connId, ctrl);
              return;
            }
            const env = parseEnvelope(f.data);
            if (env) emitLive(env);
          });
          for (;;) {
            const { done, value } = await reader.read();
            if (done || stopped || ctrl.signal.aborted) break;
            if (value) parser.push(decoder.decode(value));
          }
          reader.cancel().catch(() => {});
        });
      } catch (e) {
        const st = failStatus(e);
        if (st === 401 || st === 426) fatal = true;
      }
      if (current === ctrl) current = null;
      if (connRef.current?.ctrl === ctrl) connRef.current = null;
      if (stopped || fatal) return;
      timer = setTimeout(() => { timer = null; void open(); }, backoffMs(attempt));
      attempt += 1;
    };

    void open();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
      current?.abort();
      current = null;
      connRef.current = null;
    };
  }, [enabled, session, subscribe]);

  // Нові розмови в списку — дописати підписку тим самим conn_id.
  const key = conversationIds.join(',');
  useEffect(() => {
    const conn = connRef.current;
    if (conn) void subscribe(conn, idsRef.current);
  }, [key, subscribe]);
}

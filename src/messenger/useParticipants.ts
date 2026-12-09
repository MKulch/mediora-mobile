// MM-7h2 (Л4): учасники розмови — GET …/participants, лише в пам'яті (правило 400).
// enabled false чи id null — без запиту; відповідь — лише для поточного id (покоління, як у useThread);
// participants_changed / conversation_updated цієї розмови — перечитати, не частіше разу на 1 с.
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/http';
import { useSession } from '../auth/SessionProvider';
import { convError, parseParticipants, type Person } from './conversationCore';
import { onLive } from './liveBus';
import { getParticipants } from './messengerApi';

export type Participants = { people: Person[]; canManage: boolean; locked: boolean };

const THROTTLE = 1000;

export function useParticipants(id: number | null, enabled: boolean): {
  data: Participants | null; error: string | null; reload(): void;
} {
  const { session, state } = useSession();
  const meId = state.kind === 'signedIn' ? state.user.id : null;
  const on = enabled && id !== null;
  // Значення з id, для якого отримано: дані іншої розмови не показуються.
  const [data, setData] = useState<{ id: number; v: Participants } | null>(null);
  const [error, setError] = useState<{ id: number; v: string } | null>(null);
  const gen = useRef(0);
  const last = useRef(0);

  const load = useCallback(() => {
    if (!on || id === null) return;
    const g = ++gen.current;
    last.current = Date.now();
    session.authed((t) => getParticipants(t, id)).then((raw) => {
      if (g !== gen.current) return;
      const p = parseParticipants(raw, meId);
      if (p) {
        setData({ id, v: p });
        setError(null);
      } else {
        setError({ id, v: convError('load', 'bad_response', null) });
      }
    }, (e: unknown) => {
      if (g !== gen.current) return;
      const code = e instanceof ApiError ? e.code : 'unknown';
      setError({ id, v: convError('load', code, e instanceof ApiError && e.message !== e.code ? e.message : null) });
    });
  }, [on, id, session, meId]);

  useEffect(() => {
    load();
    return () => { gen.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!on || id === null) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onLive((ev) => {
      if (ev.type !== 'participants_changed' && ev.type !== 'conversation_updated') return;
      if (Number(ev.data.conversation_id) !== id) return;
      const wait = THROTTLE - (Date.now() - last.current);
      if (wait <= 0) load();
      else if (timer === null) timer = setTimeout(() => { timer = null; load(); }, wait);
    });
    return () => {
      off();
      if (timer !== null) clearTimeout(timer);
    };
  }, [on, id, load]);

  return {
    data: on && data !== null && data.id === id ? data.v : null,
    error: on && error !== null && error.id === id ? error.v : null,
    reload: load,
  };
}

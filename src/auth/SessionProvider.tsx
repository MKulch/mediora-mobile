// MM-5c (Л4): одна Session на застосунок, доступна екранам маршрутів. Лише обгортка — ядро сесії не змінюється.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { ApiError, request } from '../api/http';
import { authApi } from './authApi';
import { signInWithGoogle } from './googleSignIn';
import { Session, type LoginResult, type SessionState } from './session';
import { secureTokenStore } from './tokenStore';

type SessionContextValue = {
  state: SessionState;
  session: Session;
  signInWithGoogle: () => Promise<LoginResult | null>;
  // Лише в __DEV__: чи є зв'язок з девом Медіори (показує профіль).
  devLine: string | null;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });
  const sessionRef = useRef<Session | null>(null);
  if (!sessionRef.current) sessionRef.current = new Session(secureTokenStore, authApi, setState);
  const session = sessionRef.current;
  const [devLine, setDevLine] = useState<string | null>(null);

  useEffect(() => {
    void session.start();
  }, [session]);

  useEffect(() => {
    if (!__DEV__) return;
    let alive = true;
    request('/api/status').then(
      () => { if (alive) setDevLine("Дев Медіори: зв'язок є"); },
      (e: unknown) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        if (alive) setDevLine(`Дев Медіори: немає зв'язку (${code})`);
      },
    );
    return () => { alive = false; };
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ state, session, signInWithGoogle: () => signInWithGoogle(session), devLine }),
    [state, session, devLine],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession поза SessionProvider');
  return v;
}

// MM-2 (Л3): ядро сесії — чистий модуль без react-native / expo; сховище й API —
// параметрами (tokenStore.ts, authApi.ts). Контракт — Медіора docs/mobile/MOBILE.md §5.1–5.4.
// ⛔ токен у console / лог (правило 401). Тест — tests/session.test.ts.

export type User = {
  id: string;
  name: string;
  email: string;
  role?: string;
  picture_url?: string | null;
  kind?: string;
};

export type StoredToken = { token: string; expires_at: string };

export type LoginResponse = StoredToken & { user: User };

export interface TokenStore {
  load(): Promise<StoredToken | null>;
  save(value: StoredToken): Promise<void>;
  clear(): Promise<void>;
}

export interface AuthApi {
  login(email: string, password: string): Promise<LoginResponse>;
  me(token: string): Promise<{ user: User }>;
  logout(token: string): Promise<void>;
}

export type SignedOutReason = 'no_token' | 'session_ended';

export type SessionState =
  | { kind: 'loading' }
  | { kind: 'signedOut'; reason: SignedOutReason }
  | { kind: 'signedIn'; user: User }
  | { kind: 'offline' };

// Відмова у формі ApiError (http.ts) без імпорту транспорту.
export type Failure = { code: string; status: number; message?: string; retryAfter?: number };

export type LoginResult = { ok: true } | { ok: false; error: Failure };

export function toFailure(e: unknown): Failure {
  if (e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string') {
    const o = e as { code: string; status?: unknown; message?: unknown; retryAfter?: unknown };
    const message = typeof o.message === 'string' && o.message !== o.code ? o.message : undefined;
    return {
      code: o.code,
      status: typeof o.status === 'number' ? o.status : 0,
      message,
      retryAfter: typeof o.retryAfter === 'number' ? o.retryAfter : undefined,
    };
  }
  return { code: 'unknown', status: 0 };
}

export class Session {
  private store: TokenStore;
  private api: AuthApi;
  private listener: (s: SessionState) => void;
  private token: string | null = null;
  state: SessionState = { kind: 'loading' };

  constructor(store: TokenStore, api: AuthApi, listener: (s: SessionState) => void = () => {}) {
    this.store = store;
    this.api = api;
    this.listener = listener;
  }

  private set(next: SessionState): SessionState {
    this.state = next;
    this.listener(next);
    return next;
  }

  // Будь-який запит з токеном — через authed: 401 → токен стерто, «сесію завершено».
  async authed<T>(fn: (token: string) => Promise<T>): Promise<T> {
    const token = this.token;
    if (!token) {
      this.set({ kind: 'signedOut', reason: 'no_token' });
      throw { code: 'unauthorized', status: 401 } satisfies Failure;
    }
    try {
      return await fn(token);
    } catch (e) {
      const f = toFailure(e);
      if (f.status === 401) {
        this.token = null;
        await this.store.clear().catch(() => {});
        this.set({ kind: 'signedOut', reason: 'session_ended' });
      }
      throw e;
    }
  }

  // Старт і «Спробувати ще»: токен зі сховища → «Хто я».
  async start(): Promise<SessionState> {
    this.set({ kind: 'loading' });
    const stored = await this.store.load().catch(() => null);
    if (!stored) {
      this.token = null;
      return this.set({ kind: 'signedOut', reason: 'no_token' });
    }
    this.token = stored.token;
    try {
      const me = await this.authed((t) => this.api.me(t));
      return this.set({ kind: 'signedIn', user: me.user });
    } catch (e) {
      if (toFailure(e).status === 401) return this.state;
      // Мережа, no_server, 5xx — токен лишається, екран «немає зв'язку».
      return this.set({ kind: 'offline' });
    }
  }

  async login(email: string, password: string): Promise<LoginResult> {
    let res: LoginResponse;
    try {
      res = await this.api.login(email, password);
    } catch (e) {
      return { ok: false, error: toFailure(e) };
    }
    try {
      await this.store.save({ token: res.token, expires_at: res.expires_at });
    } catch {
      return { ok: false, error: { code: 'storage', status: 0 } };
    }
    this.token = res.token;
    this.set({ kind: 'signedIn', user: res.user });
    return { ok: true };
  }

  // «Вийти»: logout best-effort, токен стирається завжди.
  async logout(): Promise<void> {
    const token = this.token;
    this.token = null;
    if (token) {
      try {
        await this.api.logout(token);
      } catch {
        // сервер недоступний чи сесію вже завершено — токен однаково стираємо
      }
    }
    await this.store.clear().catch(() => {});
    this.set({ kind: 'signedOut', reason: 'no_token' });
  }
}

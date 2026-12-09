// MM-2 (Л3): ядро сесії — чистий модуль без react-native / expo; сховище й API —
// параметрами (tokenStore.ts, authApi.ts). Контракт — Медіора docs/mobile/MOBILE.md §5.1–5.4, §5.7, §5.8.
// ⛔ токен у console / лог (правило 401). Тест — tests/session.test.ts.

export type User = {
  id: string;
  name: string;
  email: string;
  role?: string;
  picture_url?: string | null;
  kind?: string;
};

// MM-7h4 (Л13): зовнішній (§5.14) — єдине місце перевірки; закритих йому маршрутів застосунок не кличе (§5.14.3).
export function isExternal(user: Pick<User, 'kind'> | null | undefined): boolean {
  return user?.kind === 'external';
}

export type StoredToken = { token: string; expires_at: string };

export type LoginResponse = StoredToken & { user: User };

export interface TokenStore {
  load(): Promise<StoredToken | null>;
  save(value: StoredToken): Promise<void>;
  clear(): Promise<void>;
}

export interface AuthApi {
  login(email: string, password: string): Promise<LoginResponse>;
  // MM-4 (Л3): вхід Google — §5.8 (МП-3); idToken ⛔ у стан, Failure, лог (правило 401).
  google(idToken: string): Promise<LoginResponse>;
  me(token: string): Promise<{ user: User }>;
  logout(token: string): Promise<void>;
}

export type SignedOutReason = 'no_token' | 'session_ended';

export type SessionState =
  | { kind: 'loading' }
  | { kind: 'signedOut'; reason: SignedOutReason }
  | { kind: 'signedIn'; user: User }
  | { kind: 'offline' }
  // MM-3 (Л3): 426 app_update_required (§5.7) — токен не стирається; canLogout — лише з токеном.
  | { kind: 'updateRequired'; message: string | null; minVersion: string | null; canLogout: boolean }
  // MM-3 (Л4): помилка клієнта на старті (bad_app_version, mixed_auth, bad_origin) — не «немає зв'язку».
  | { kind: 'appError'; code: string };

// Відмова у формі ApiError (http.ts) без імпорту транспорту.
export type Failure = { code: string; status: number; message?: string; retryAfter?: number; minVersion?: string };

const CLIENT_ERRORS = new Set(['bad_app_version', 'mixed_auth', 'bad_origin']);

function isUpdateRequired(f: Failure): boolean {
  return f.status === 426;
}

function updateState(f: Failure, canLogout: boolean): SessionState {
  return { kind: 'updateRequired', message: f.message ?? null, minVersion: f.minVersion ?? null, canLogout };
}

export type LoginResult = { ok: true } | { ok: false; error: Failure };

export function toFailure(e: unknown): Failure {
  if (e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string') {
    const o = e as { code: string; status?: unknown; message?: unknown; retryAfter?: unknown; minVersion?: unknown };
    const message = typeof o.message === 'string' && o.message !== o.code ? o.message : undefined;
    return {
      code: o.code,
      status: typeof o.status === 'number' ? o.status : 0,
      message,
      retryAfter: typeof o.retryAfter === 'number' ? o.retryAfter : undefined,
      minVersion: typeof o.minVersion === 'string' ? o.minVersion : undefined,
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

  // Будь-який запит з токеном — через authed: 401 → токен стерто, «сесію завершено»;
  // 426 → «Онови застосунок», токен лишається (MM-3, Л3а).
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
      } else if (isUpdateRequired(f)) {
        this.set(updateState(f, true));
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
      const f = toFailure(e);
      // 401 і 426 — стан уже поставив authed (Л3б).
      if (f.status === 401 || isUpdateRequired(f)) return this.state;
      if (CLIENT_ERRORS.has(f.code)) return this.set({ kind: 'appError', code: f.code });
      // Мережа, no_server, 5xx — токен лишається, екран «немає зв'язку».
      return this.set({ kind: 'offline' });
    }
  }

  login(email: string, password: string): Promise<LoginResult> {
    return this.signIn(() => this.api.login(email, password));
  }

  // MM-4 (Л3): вхід Google — та сама поведінка, що й паролем.
  loginWithGoogle(idToken: string): Promise<LoginResult> {
    return this.signIn(() => this.api.google(idToken));
  }

  // Спільне для входів: одне місце для 426 і збереження токена.
  private async signIn(call: () => Promise<LoginResponse>): Promise<LoginResult> {
    let res: LoginResponse;
    try {
      res = await call();
    } catch (e) {
      const f = toFailure(e);
      // 426 на вході — токена немає, вийти нема з чого (Л3в).
      if (isUpdateRequired(f)) this.set(updateState(f, false));
      return { ok: false, error: f };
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

// MM-2 Т1: ядро сесії (Л3) з підробними сховищем і API; без react-native / expo.
// Запуск: node --experimental-strip-types tests/session.test.ts
import { loginErrorText } from '../src/auth/messages.ts';
import { Session, toFailure } from '../src/auth/session.ts';
import type { AuthApi, LoginResponse, StoredToken, TokenStore, User } from '../src/auth/session.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

class FakeStore implements TokenStore {
  value: StoredToken | null;
  constructor(v: StoredToken | null = null) { this.value = v; }
  async load() { return this.value; }
  async save(v: StoredToken) { this.value = v; }
  async clear() { this.value = null; }
}

const err = (code: string, status: number, retryAfter?: number) =>
  Object.assign(new Error(code), { code, status, retryAfter });

const USER: User = { id: '7', name: 'Тест', email: 't@example.com', role: 'user', picture_url: null, kind: 'staff' };
const LOGIN_OK: LoginResponse = { token: 'tok-1', expires_at: '2027-03-07T00:00:00Z', user: USER };

type Mode = { login?: unknown; me?: unknown; logout?: unknown };
function fakeApi(mode: Mode, calls: string[] = []): AuthApi {
  return {
    async login() { calls.push('login'); if (mode.login) throw mode.login; return LOGIN_OK; },
    async me(t) { calls.push('me:' + t); if (mode.me) throw mode.me; return { user: USER }; },
    async logout(t) { calls.push('logout:' + t); if (mode.logout) throw mode.logout; },
  };
}

async function main(): Promise<void> {
  // вхід — токен збережено, user є
  {
    const store = new FakeStore();
    const s = new Session(store, fakeApi({}));
    const r = await s.login('a@b.c', 'pw');
    check('вхід: ok', r.ok);
    check('вхід: токен збережено', store.value?.token === 'tok-1' && store.value?.expires_at === LOGIN_OK.expires_at);
    check('вхід: стан signedIn з user', s.state.kind === 'signedIn' && s.state.user.id === '7');
  }
  // помилка входу — токен не збережено, код і retryAfter доходять
  {
    const store = new FakeStore();
    const s = new Session(store, fakeApi({ login: err('too_many_attempts', 429, 120) }));
    const r = await s.login('a@b.c', 'pw');
    check('помилка входу: не ok', !r.ok);
    check('помилка входу: код і retryAfter', !r.ok && r.error.code === 'too_many_attempts' && r.error.retryAfter === 120 && r.error.status === 429);
    check('помилка входу: токен не збережено', store.value === null);
    check('помилка входу: стан не signedIn', s.state.kind !== 'signedIn');
    const r2 = await new Session(new FakeStore(), fakeApi({ login: err('invalid_credentials', 401) })).login('a', 'b');
    check('помилка входу 401: код invalid_credentials', !r2.ok && r2.error.code === 'invalid_credentials');
  }
  // старт без токена → вихід
  {
    const calls: string[] = [];
    const s = new Session(new FakeStore(), fakeApi({}, calls));
    const st = await s.start();
    check('старт без токена: signedOut no_token', st.kind === 'signedOut' && st.reason === 'no_token');
    check('старт без токена: /auth/me не викликано', calls.length === 0);
  }
  // старт з токеном і 200 /auth/me → вхід виконано
  {
    const calls: string[] = [];
    const seen: string[] = [];
    const s = new Session(new FakeStore({ token: 'tok-9', expires_at: 'x' }), fakeApi({}, calls), (st) => seen.push(st.kind));
    const st = await s.start();
    check('старт з токеном: signedIn', st.kind === 'signedIn' && st.user.email === USER.email);
    check('старт з токеном: me з Bearer того токена', calls.includes('me:tok-9'));
    check('старт: спершу loading', seen[0] === 'loading');
  }
  // 401 → токен стерто, причина «сесію завершено»
  {
    const store = new FakeStore({ token: 'tok-9', expires_at: 'x' });
    const s = new Session(store, fakeApi({ me: err('unauthorized', 401) }));
    const st = await s.start();
    check('401 на старті: токен стерто', store.value === null);
    check('401 на старті: session_ended', st.kind === 'signedOut' && st.reason === 'session_ended');
  }
  // 401 на будь-якому запиті з токеном (authed)
  {
    const store = new FakeStore();
    const s = new Session(store, fakeApi({}));
    await s.login('a', 'b');
    let thrown = false;
    try { await s.authed(async () => { throw err('unauthorized', 401); }); } catch { thrown = true; }
    check('401 на запиті: помилка далі', thrown);
    check('401 на запиті: токен стерто', store.value === null);
    check('401 на запиті: session_ended', s.state.kind === 'signedOut' && s.state.reason === 'session_ended');
  }
  // немає мережі → немає зв'язку, токен лишився
  {
    const store = new FakeStore({ token: 'tok-9', expires_at: 'x' });
    const s = new Session(store, fakeApi({ me: err('network', 0) }));
    const st = await s.start();
    check('мережа: offline', st.kind === 'offline');
    check('мережа: токен лишився', store.value?.token === 'tok-9');
    const st500 = await new Session(store, fakeApi({ me: err('internal_error', 500) })).start();
    check('500: offline, токен лишився', st500.kind === 'offline' && store.value?.token === 'tok-9');
  }
  // вихід
  {
    const store = new FakeStore();
    const calls: string[] = [];
    const s = new Session(store, fakeApi({ logout: err('network', 0) }, calls));
    await s.login('a', 'b');
    await s.logout();
    check('вихід без сервера: logout викликано з токеном', calls.includes('logout:tok-1'));
    check('вихід без сервера: токен стерто', store.value === null);
    check('вихід без сервера: signedOut', s.state.kind === 'signedOut');
    const store2 = new FakeStore();
    const s2 = new Session(store2, fakeApi({}));
    await s2.login('a', 'b');
    await s2.logout();
    check('вихід: токен стерто', store2.value === null);
  }
  // тексти помилок входу (Л6)
  {
    const t = (code: string, extra: { message?: string; retryAfter?: number } = {}) =>
      loginErrorText({ code, status: 0, ...extra });
    check('Л6 message сервера має перевагу', t('invalid_credentials', { message: 'Від сервера' }) === 'Від сервера');
    check('Л6 invalid_credentials', t('invalid_credentials') === 'Неправильна пошта або пароль.');
    check('Л6 account_disabled', t('account_disabled') === 'Обліковий запис вимкнено. Звернись до адміністратора.');
    check('Л6 app_external_closed', t('app_external_closed') === 'Застосунок поки відкритий лише для співробітників.');
    check('Л6 too_many_attempts 61 с → 2 хв', t('too_many_attempts', { retryAfter: 61 }) === 'Забагато спроб. Спробуй через 2 хв.');
    check('Л6 too_many_attempts без Retry-After → 1 хв', t('too_many_attempts') === 'Забагато спроб. Спробуй через 1 хв.');
    check('Л6 network', t('network') === 'Немає зв\'язку з Медіорою. Перевір інтернет і спробуй ще.');
    check('Л6 no_server', t('no_server') === t('network'));
    check('Л6 mixed_auth', t('mixed_auth') === 'Помилка застосунку (mixed_auth). Напиши адміністратору.');
    check('Л6 bad_origin', t('bad_origin') === 'Помилка застосунку (bad_origin). Напиши адміністратору.');
    check('Л6 інше', t('internal_error') === 'Не вдалося увійти (internal_error).');
    // toFailure: message, що дорівнює коду (ApiError без message), — не message сервера
    check('toFailure: message = code не показується', loginErrorText(toFailure(err('invalid_credentials', 401))) === 'Неправильна пошта або пароль.');
  }
}

main().then(
  () => {
    console.log(`${pass} PASS / ${fail} FAIL`);
    if (fail) process.exitCode = 1;
  },
  (e) => { console.log('FAIL: виняток ' + String(e)); process.exitCode = 1; },
);

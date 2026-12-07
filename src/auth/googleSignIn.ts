// MM-4 (Л4–Л5): нативний вхід Google — одна спроба: Google signIn → Session.loginWithGoogle → вихід з Google SDK.
// Бібліотеку вантажимо ЛІНИВО: у Expo Go нативного модуля немає, імпорт упав би — тоді google_unavailable.
// Ядро сесії цей модуль не імпортує. idToken ⛔ у стан, Failure, console, лог (правило 401).
import { Platform } from 'react-native';

import { GOOGLE_CONFIG } from './googleConfig';
import { fromSignInError, fromSignInResponse, type GoogleAttempt } from './googleResult';
import type { LoginResult, Session } from './session';

type Lib = typeof import('@react-native-google-signin/google-signin');

let lib: Lib | null = null;
let configured = false;

function loadLib(): Lib | null {
  if (lib) return lib;
  try {
    lib = require('@react-native-google-signin/google-signin') as Lib;
  } catch {
    lib = null;
  }
  return lib;
}

// Вибір акаунта Google → розмічений результат (Л4).
async function pickAccount(g: Lib): Promise<GoogleAttempt> {
  try {
    if (!configured) {
      g.GoogleSignin.configure(GOOGLE_CONFIG);
      configured = true;
    }
    if (Platform.OS === 'android') await g.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    return fromSignInResponse(await g.GoogleSignin.signIn());
  } catch (e) {
    return fromSignInError(e, g.statusCodes);
  }
}

// null — скасовано людиною: жодного запиту на сервер і жодного тексту.
export async function signInWithGoogle(session: Session): Promise<LoginResult | null> {
  const g = loadLib();
  if (!g) return { ok: false, error: { code: 'google_unavailable', status: 0 } };
  const a = await pickAccount(g);
  if (a.kind === 'cancelled') return null;
  try {
    if (a.kind === 'error') return { ok: false, error: { code: a.code, status: 0 } };
    return await session.loginWithGoogle(a.idToken);
  } finally {
    // Google видав акаунт — виходимо з SDK, щоб наступне натискання знову показало вибір акаунта (Л5).
    if (a.kind === 'token' || a.code === 'google_no_token') await g.GoogleSignin.signOut().catch(() => {});
  }
}

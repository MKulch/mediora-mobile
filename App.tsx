import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError, request } from './src/api/http';
import { authApi } from './src/auth/authApi';
import { signInWithGoogle } from './src/auth/googleSignIn';
import { Session, type SessionState } from './src/auth/session';
import { secureTokenStore } from './src/auth/tokenStore';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { UpdateScreen } from './src/screens/UpdateScreen';

// MM-2 (Л5): навігація — станом сесії, без бібліотеки.
export default function App() {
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

  let screen;
  switch (state.kind) {
    case 'loading':
      screen = (
        <View style={styles.container}>
          <Text>Завантаження…</Text>
        </View>
      );
      break;
    case 'offline':
      screen = (
        <View style={styles.container}>
          <Text style={styles.text}>Немає зв'язку з Медіорою.</Text>
          <Pressable style={styles.button} onPress={() => void session.start()}>
            <Text style={styles.buttonText}>Спробувати ще</Text>
          </Pressable>
        </View>
      );
      break;
    case 'updateRequired':
      screen = (
        <UpdateScreen
          message={state.message}
          minVersion={state.minVersion}
          currentVersion={Constants.expoConfig?.version ?? '0.0.0'}
          canLogout={state.canLogout}
          onRetry={() => void session.start()}
          onLogout={() => void session.logout()}
        />
      );
      break;
    case 'appError':
      screen = (
        <View style={styles.container}>
          <Text style={styles.text}>{`Помилка застосунку (${state.code}). Напиши адміністратору.`}</Text>
          <Pressable style={styles.button} onPress={() => void session.start()}>
            <Text style={styles.buttonText}>Спробувати ще</Text>
          </Pressable>
        </View>
      );
      break;
    case 'signedOut':
      screen = (
        <LoginScreen
          sessionEnded={state.reason === 'session_ended'}
          onLogin={(email, password) => session.login(email, password)}
          onGoogle={() => signInWithGoogle(session)}
        />
      );
      break;
    case 'signedIn':
      screen = <HomeScreen user={state.user} devLine={devLine} onLogout={() => void session.logout()} />;
      break;
  }

  return (
    <>
      {screen}
      <StatusBar style="auto" />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { marginBottom: 16 },
  button: { borderWidth: 1, borderColor: '#2563eb', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 24 },
  buttonText: { color: '#2563eb', fontWeight: '600' },
});

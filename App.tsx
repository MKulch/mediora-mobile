// Підшляхи, а не корінь пакета: корінь тягне в збірку всі 18 накреслень (~6 МБ), нам потрібні 4.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from '@expo-google-fonts/inter/useFonts';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError, request } from './src/api/http';
import { authApi } from './src/auth/authApi';
import { signInWithGoogle } from './src/auth/googleSignIn';
import { Session, type SessionState } from './src/auth/session';
import { secureTokenStore } from './src/auth/tokenStore';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { UpdateScreen } from './src/screens/UpdateScreen';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';
import { AppText } from './src/ui/AppText';
import { Button } from './src/ui/Button';
import { Screen } from './src/ui/Screen';

// MM-5a (Л7): заставка тримається до шрифтів і першого стану сесії (не довше 3 с від старту).
SplashScreen.preventAutoHideAsync().catch(() => {});

const SPLASH_MAX_MS = 3000;
// Запобіжник: шрифти не відповіли за 10 с — далі системним шрифтом, щоб заставка не висіла вічно.
const FONTS_MAX_MS = 10000;

// MM-2 (Л5): навігація — станом сесії, без бібліотеки.
export default function App() {
  const [state, setState] = useState<SessionState>({ kind: 'loading' });
  const sessionRef = useRef<Session | null>(null);
  if (!sessionRef.current) sessionRef.current = new Session(secureTokenStore, authApi, setState);
  const session = sessionRef.current;

  const [devLine, setDevLine] = useState<string | null>(null);
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [splashTimeUp, setSplashTimeUp] = useState(false);
  const [fontsTimeUp, setFontsTimeUp] = useState(false);
  const fontsReady = fontsLoaded || fontError != null || fontsTimeUp;
  const showUi = fontsReady && (state.kind !== 'loading' || splashTimeUp);

  useEffect(() => {
    void session.start();
  }, [session]);

  useEffect(() => {
    const a = setTimeout(() => setSplashTimeUp(true), SPLASH_MAX_MS);
    const b = setTimeout(() => setFontsTimeUp(true), FONTS_MAX_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);

  useEffect(() => {
    if (showUi) SplashScreen.hideAsync().catch(() => {});
  }, [showUi]);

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
      screen = <LoadingScreen />;
      break;
    case 'offline':
      screen = <RetryScreen text="Немає зв'язку з Медіорою." onRetry={() => void session.start()} />;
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
        <RetryScreen
          text={`Помилка застосунку (${state.code}). Напиши адміністратору.`}
          onRetry={() => void session.start()}
        />
      );
      break;
    case 'signedOut':
      screen = (
        <LoginScreen
          sessionEnded={state.reason === 'session_ended'}
          version={Constants.expoConfig?.version ?? '0.0.0'}
          onLogin={(email, password) => session.login(email, password)}
          onGoogle={() => signInWithGoogle(session)}
        />
      );
      break;
    case 'signedIn':
      screen = <HomeScreen user={state.user} devLine={devLine} onLogout={() => void session.logout()} />;
      break;
  }

  // До готовності шрифтів (чи їхньої помилки) — жодного тексту: видно заставку.
  if (!fontsReady) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider preference="system" fontsLoaded={fontsLoaded}>
        {screen}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function LoadingScreen() {
  const { colors } = useTheme();
  return (
    <Screen centered>
      <ActivityIndicator size="large" color={colors.accent} accessibilityLabel="Завантаження…" />
    </Screen>
  );
}

function RetryScreen({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <Screen centered>
      <AppText variant="body" style={styles.text}>{text}</AppText>
      <Button label="Спробувати ще" onPress={onRetry} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { textAlign: 'center', marginBottom: 16 },
});

// MM-5c (Л4): корінь застосунку (expo-router) — перенесено з App.tsx: заставка, шрифти, сесія, службові стани.
// Підшляхи, а не корінь пакета: корінь тягне в збірку всі 18 накреслень (~6 МБ), нам потрібні 4.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from '@expo-google-fonts/inter/useFonts';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSession } from '../src/auth/SessionProvider';
import { MessengerProvider } from '../src/messenger/MessengerProvider';
import { NotificationsProvider } from '../src/notifications/NotificationsProvider';
import { PushProvider, PushRouteHandler } from '../src/push/PushProvider';
import { TasksProvider } from '../src/tasks/TasksProvider';
import { LoadingScreen, RetryScreen } from '../src/screens/StatusScreens';
import { UpdateScreen } from '../src/screens/UpdateScreen';
import { loadPreference } from '../src/theme/preference';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import type { SchemePreference } from '../src/theme/tokens';

// MM-5a (Л7): заставка тримається до шрифтів і першого стану сесії (не довше 3 с від старту).
// expo-router не ховає заставку сам, якщо її втримано тут (той самий нативний ExpoSplashScreen).
SplashScreen.preventAutoHideAsync().catch(() => {});

const SPLASH_MAX_MS = 3000;
// Запобіжник: шрифти не відповіли за 10 с — далі системним шрифтом, щоб заставка не висіла вічно.
const FONTS_MAX_MS = 10000;
// MM-5d (Л3): збережена тема не прочиталась за 1 с — 'system', щоб заставка не чекала сховища.
const PREFERENCE_MAX_MS = 1000;

export default function RootLayout() {
  // Сесія стартує одразу, паралельно зі шрифтами (як в App.tsx до MM-5c).
  // MM-7f (Л9): жести (gesture-handler) — корінь у GestureHandlerRootView.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SessionProvider>
      <PushProvider>
        <MessengerProvider>
          <NotificationsProvider>
            <TasksProvider>
              <Root />
            </TasksProvider>
          </NotificationsProvider>
        </MessengerProvider>
      </PushProvider>
    </SessionProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { state } = useSession();
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [splashTimeUp, setSplashTimeUp] = useState(false);
  const [fontsTimeUp, setFontsTimeUp] = useState(false);
  const [preference, setPreference] = useState<SchemePreference | null>(null);
  const fontsReady = (fontsLoaded || fontError != null || fontsTimeUp) && preference !== null;
  const showUi = fontsReady && (state.kind !== 'loading' || splashTimeUp);

  useEffect(() => {
    const a = setTimeout(() => setSplashTimeUp(true), SPLASH_MAX_MS);
    const b = setTimeout(() => setFontsTimeUp(true), FONTS_MAX_MS);
    const c = setTimeout(() => setPreference((p) => p ?? 'system'), PREFERENCE_MAX_MS);
    void loadPreference().then((p) => setPreference((cur) => cur ?? p));
    return () => { clearTimeout(a); clearTimeout(b); clearTimeout(c); };
  }, []);

  useEffect(() => {
    if (showUi) SplashScreen.hideAsync().catch(() => {});
  }, [showUi]);

  // До готовності шрифтів (чи їхньої помилки) і теми — жодного тексту: видно заставку.
  if (!fontsReady) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider initialPreference={preference} fontsLoaded={fontsLoaded}>
        <RootNavigator />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

// Службові стани — замість стека; вхід і вихід — охороною маршрутів (без ручних переходів).
function RootNavigator() {
  const { state, session } = useSession();
  const theme = useTheme();
  const version = Constants.expoConfig?.version ?? '0.0.0';

  switch (state.kind) {
    case 'loading':
      return <LoadingScreen />;
    case 'offline':
      return <RetryScreen text="Немає зв'язку з Медіорою." onRetry={() => void session.start()} />;
    case 'appError':
      return (
        <RetryScreen
          text={`Помилка застосунку (${state.code}). Напиши адміністратору.`}
          onRetry={() => void session.start()}
        />
      );
    case 'updateRequired':
      return (
        <UpdateScreen
          message={state.message}
          minVersion={state.minVersion}
          currentVersion={version}
          canLogout={state.canLogout}
          onRetry={() => void session.start()}
          onLogout={() => void session.logout()}
        />
      );
  }

  const signedIn = state.kind === 'signedIn';
  const c = theme.colors;
  return (
    <>
    {signedIn ? <PushRouteHandler /> : null}
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="profile"
          options={{
            title: 'Профіль',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="chat/[id]"
          options={{
            title: 'Розмова',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="task-chat/[id]"
          options={{
            title: 'Обговорення',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="task-history/[id]"
          options={{
            title: 'Історія',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="task-desc/[id]"
          options={{
            title: 'Опис',
            headerShown: true,
            headerTitleAlign: 'center',
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="task-new"
          options={{
            title: 'Нове завдання',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="task/[id]"
          options={{
            title: 'Завдання',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="chat-info/[id]"
          options={{
            title: 'Про розмову',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="chat-shared/[id]"
          options={{
            title: 'Медіа й файли',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
        <Stack.Screen
          name="search"
          options={{
            title: 'Пошук',
            headerShown: true,
            headerStyle: { backgroundColor: c.surface },
            headerTintColor: c.accentText,
            headerTitleStyle: { color: c.text, ...(theme.fontsLoaded ? { fontFamily: theme.type.subtitle.fontFamily } : null) },
            headerBackButtonDisplayMode: 'minimal',
          }}
        />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
    </>
  );
}

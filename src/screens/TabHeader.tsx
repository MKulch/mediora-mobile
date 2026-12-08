// MM-7a (Л7а): спільний заголовок вкладок — кнопка профілю й картка «Увімкни сповіщення».
// MM-7c (Л7): великої назви немає — один рядок: ліворуч `children` (фільтри «Чатів»), праворуч «Профіль»;
// назва вкладки — лише для читача екрана.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useSession } from '../auth/SessionProvider';
import { useMedioraImage } from '../media/useMedioraImage';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { Avatar } from '../ui/Avatar';
import { PushBanner } from './PushBanner';

export function TabHeader({ title, children }: { title: string; children?: ReactNode }) {
  const theme = useTheme();
  const { state } = useSession();
  const src = useMedioraImage(state.kind === 'signedIn' ? state.user.picture_url : null);
  return (
    <>
      <View style={[styles.header, { gap: theme.space.sm }]}>
        <View accessible accessibilityRole="header" accessibilityLabel={title} style={styles.srOnly} />
        <View style={styles.fill}>{children}</View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Профіль"
          onPress={() => router.push('/profile')}
          hitSlop={theme.space.xs}
          style={({ pressed }) => [styles.profile, pressed ? styles.pressed : null]}
        >
          {state.kind === 'signedIn' ? (
            <Avatar
              name={state.user.name}
              pictureUrl={src?.uri ?? null}
              headers={src?.headers}
              colorKey={Number(state.user.id)}
              size={32}
            />
          ) : (
            <Ionicons name="person-circle-outline" size={32} color={theme.colors.accentText} />
          )}
        </Pressable>
      </View>
      <PushBanner />
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: minTouch },
  fill: { flex: 1 },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  profile: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});

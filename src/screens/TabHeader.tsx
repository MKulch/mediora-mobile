// MM-7a (Л7а): спільний заголовок вкладок — назва, кнопка профілю й картка «Увімкни сповіщення».
// Перенесено з TabPlaceholder.tsx без змін поведінки й текстів.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useSession } from '../auth/SessionProvider';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { PushBanner } from './PushBanner';

export function TabHeader({ title }: { title: string }) {
  const theme = useTheme();
  const { state } = useSession();
  return (
    <>
      <View style={[styles.header, { gap: theme.space.sm }]}>
        <AppText variant="title" accessibilityRole="header" style={styles.title}>{title}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Профіль"
          onPress={() => router.push('/profile')}
          hitSlop={theme.space.xs}
          style={({ pressed }) => [styles.profile, pressed ? styles.pressed : null]}
        >
          {state.kind === 'signedIn' ? (
            <Avatar name={state.user.name} pictureUrl={state.user.picture_url} size={32} />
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
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  profile: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});

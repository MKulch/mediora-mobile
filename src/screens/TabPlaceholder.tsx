// MM-5c (Л6): порожній стан вкладки — заголовок, кнопка профілю, іконка, «Скоро тут» і пояснення.
// Нижню безпечну зону бере панель вкладок — екран лише з верхньою.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useSession } from '../auth/SessionProvider';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Screen } from '../ui/Screen';
import { PushBanner } from './PushBanner';

type Props = {
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  text: string;
};

export function TabPlaceholder({ title, icon, text }: Props) {
  const theme = useTheme();
  const { state } = useSession();
  return (
    <Screen scroll insets="top">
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
      <View style={[styles.body, { gap: theme.space.sm, paddingVertical: theme.space.xl }]}>
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name={icon} size={48} color={theme.colors.accent} />
        </View>
        <AppText variant="subtitle" style={styles.center}>Скоро тут</AppText>
        <AppText variant="body" color="textMuted" style={[styles.center, styles.text]}>{text}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  profile: { minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  text: { maxWidth: 320 },
});

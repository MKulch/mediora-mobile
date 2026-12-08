// MM-5c (Л6): порожній стан вкладки — заголовок, кнопка профілю, іконка, «Скоро тут» і пояснення.
// Нижню безпечну зону бере панель вкладок — екран лише з верхньою.
// MM-7a (Л7а): заголовок і картка сповіщень — спільний TabHeader.
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Screen } from '../ui/Screen';
import { TabHeader } from './TabHeader';

type Props = {
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  text: string;
};

export function TabPlaceholder({ title, icon, text }: Props) {
  const theme = useTheme();
  return (
    <Screen scroll insets="top">
      <TabHeader title={title} />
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
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  text: { maxWidth: 320 },
});

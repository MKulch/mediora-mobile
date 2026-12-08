// MM-6 (Л6, Л7): картка дозволу на сповіщення — на всіх трьох вкладках, між заголовком і порожнім станом.
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { usePush } from '../push/PushProvider';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

export function PushBanner() {
  const theme = useTheme();
  const { banner, enable, openSettings, dismiss } = usePush();
  // Ширина кнопки росте з розміром шрифту: великий шрифт — кнопки одна під одною.
  const { fontScale } = useWindowDimensions();
  if (banner === 'none') return null;
  const basis = { flexBasis: BUTTON_BASIS * fontScale };

  const ask = banner === 'ask';
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.md,
          padding: theme.space.lg,
          gap: theme.space.md,
          marginTop: theme.space.md,
        },
      ]}
    >
      <View style={[styles.row, { gap: theme.space.md }]}>
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <Ionicons name="notifications-outline" size={24} color={theme.colors.accent} />
        </View>
        <View style={[styles.texts, { gap: theme.space.xs }]}>
          <AppText variant="subtitle" accessibilityRole="header">
            {ask ? 'Увімкни сповіщення' : 'Сповіщення вимкнено'}
          </AppText>
          <AppText variant="body" color="textMuted">
            {ask ? 'Щоб не пропустити нові повідомлення й завдання.' : 'Увімкни їх у налаштуваннях телефона.'}
          </AppText>
        </View>
      </View>
      <View style={[styles.buttons, { gap: theme.space.sm }]}>
        <View style={[styles.button, basis]}>
          {ask ? (
            <Button label="Увімкнути" onPress={() => void enable()} />
          ) : (
            <Button label="Відкрити налаштування" onPress={openSettings} />
          )}
        </View>
        <View style={[styles.button, basis]}>
          <Button label="Не зараз" variant="secondary" onPress={dismiss} />
        </View>
      </View>
    </View>
  );
}

const BUTTON_BASIS = 140;

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  texts: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap' },
  button: { flexGrow: 1 },
});

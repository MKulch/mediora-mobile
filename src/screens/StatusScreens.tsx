// MM-5c (Л4): службові екрани завантаження й повтору — перенесено з App.tsx без змін поведінки.
import { ActivityIndicator, StyleSheet } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

export function LoadingScreen() {
  const { colors } = useTheme();
  return (
    <Screen centered>
      <ActivityIndicator size="large" color={colors.accent} accessibilityLabel="Завантаження…" />
    </Screen>
  );
}

export function RetryScreen({ text, onRetry }: { text: string; onRetry: () => void }) {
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

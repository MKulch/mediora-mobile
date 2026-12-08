// MM-5c (Л7): профіль — ім'я, пошта, «Вийти» з підтвердженням, версія. Заголовок і «Назад» дає стек.
import { Alert, StyleSheet, View } from 'react-native';

import type { User } from '../auth/session';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

type Props = {
  user: User;
  version: string;
  devLine: string | null;
  onLogout: () => void;
};

export function ProfileScreen({ user, version, devLine, onLogout }: Props) {
  const theme = useTheme();
  const confirmLogout = () =>
    Alert.alert('Вийти з Медіори на цьому телефоні?', undefined, [
      { text: 'Скасувати', style: 'cancel' },
      { text: 'Вийти', style: 'destructive', onPress: onLogout },
    ]);

  return (
    <Screen scroll insets="bottom">
      <View style={[styles.who, { gap: theme.space.xs, marginBottom: theme.space.xl }]}>
        <AppText variant="subtitle" accessibilityRole="header">{user.name}</AppText>
        <AppText variant="body" color="textMuted">{user.email}</AppText>
      </View>
      <Button variant="destructive" label="Вийти" onPress={confirmLogout} />
      <View style={[styles.footer, { gap: theme.space.xs, paddingTop: theme.space.xl }]}>
        <AppText variant="caption" color="textMuted">{`Версія ${version}`}</AppText>
        {__DEV__ && devLine ? <AppText variant="caption" color="textMuted">{devLine}</AppText> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: {},
  footer: { flexGrow: 1, justifyContent: 'flex-end' },
});

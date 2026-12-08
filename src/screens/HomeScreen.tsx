// MM-2 (Л5): головний екран — хто я (з /auth/me чи відповіді входу) і «Вийти».
// MM-5b (Л8): тимчасовий до MM-5c — стиль Mediora, без заголовка.
import { Image, StyleSheet, View } from 'react-native';

import type { User } from '../auth/session';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

type Props = {
  user: User;
  devLine: string | null;
  onLogout: () => void;
};

export function HomeScreen({ user, devLine, onLogout }: Props) {
  const theme = useTheme();
  return (
    <Screen scroll centered>
      <View style={[styles.column, { gap: theme.space.sm }]}>
        <Image source={require('../../assets/brand/logo-tile.png')} style={styles.tile} accessible={false} />
        <AppText variant="subtitle" accessibilityRole="header" style={styles.center}>{user.name}</AppText>
        <AppText color="textMuted" style={styles.center}>{user.email}</AppText>
        <View style={[styles.actions, { marginTop: theme.space.lg }]}>
          <Button variant="secondary" label="Вийти" onPress={onLogout} />
        </View>
        {__DEV__ && devLine ? (
          <AppText variant="caption" color="textMuted" style={[styles.center, { marginTop: theme.space.lg }]}>{devLine}</AppText>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 400, alignItems: 'center' },
  tile: { width: 64, height: 64 },
  center: { textAlign: 'center' },
  actions: { alignSelf: 'stretch' },
});

// MM-3 (Л5): екран «Онови застосунок» — 426 app_update_required (Медіора MOBILE.md §5.7).
// Текст — message сервера (правило 403). Кнопки «Відкрити магазин» поки немає — застосунку ще немає в магазинах.
// MM-5b (Л7): стиль Mediora — плитка, токени теми, компоненти src/ui.
import { Image, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

type Props = {
  message: string | null;
  minVersion: string | null;
  currentVersion: string;
  canLogout: boolean;
  onRetry: () => void;
  onLogout: () => void;
};

export function UpdateScreen({ message, minVersion, currentVersion, canLogout, onRetry, onLogout }: Props) {
  const theme = useTheme();
  return (
    <Screen scroll centered>
      <View style={[styles.column, { gap: theme.space.md }]}>
        <Image source={require('../../assets/brand/logo-tile.png')} style={styles.tile} accessible={false} />
        <AppText variant="title" accessibilityRole="header" style={styles.center}>Онови застосунок</AppText>
        <AppText style={styles.center}>{message ?? 'Онови застосунок, щоб продовжити.'}</AppText>
        {minVersion ? (
          <AppText color="textMuted" style={styles.center}>{`Твоя версія — ${currentVersion}, потрібна — ${minVersion} або новіша.`}</AppText>
        ) : null}
        <AppText color="textMuted" style={styles.center}>Встанови нову версію Mediora і відкрий застосунок знову.</AppText>
        <View style={[styles.actions, { gap: theme.space.md, marginTop: theme.space.md }]}>
          <Button label="Спробувати ще" onPress={onRetry} />
          {canLogout ? <Button variant="secondary" label="Вийти" onPress={onLogout} /> : null}
        </View>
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

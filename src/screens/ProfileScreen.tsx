// MM-5c (Л7), MM-5d (Л4, Л5): профіль — аватар, ім'я, пошта, тема, «Вийти» з підтвердженням, версія.
// Заголовок і «Назад» дає стек.
// MM-7c (Л3, Л4, Л6): фото з Медіори, колір за id людини; розділ «Чати» — перемикач «Чекають на тебе».
import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import type { User } from '../auth/session';
import { useMedioraImage } from '../media/useMedioraImage';
import { useMessenger } from '../messenger/MessengerProvider';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch, type SchemePreference } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

type Props = {
  user: User;
  version: string;
  devLine: string | null;
  onLogout: () => void;
};

const THEME_OPTIONS: { value: SchemePreference; label: string }[] = [
  { value: 'system', label: 'Як у системі' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
];

export function ProfileScreen({ user, version, devLine, onLogout }: Props) {
  const theme = useTheme();
  const c = theme.colors;
  const src = useMedioraImage(user.picture_url);
  const { showWaiting, setShowWaiting } = useMessenger();
  const confirmLogout = () =>
    Alert.alert('Вийти з Медіори на цьому телефоні?', undefined, [
      { text: 'Скасувати', style: 'cancel' },
      { text: 'Вийти', style: 'destructive', onPress: onLogout },
    ]);

  return (
    <Screen scroll insets="bottom">
      <View style={[styles.who, { gap: theme.space.xs, marginBottom: theme.space.xl }]}>
        <View style={{ marginBottom: theme.space.sm }}>
          <Avatar name={user.name} pictureUrl={src?.uri ?? null} headers={src?.headers} colorKey={Number(user.id)} size={72} />
        </View>
        <AppText variant="subtitle" accessibilityRole="header">{user.name}</AppText>
        <AppText variant="body" color="textMuted">{user.email}</AppText>
      </View>
      <View style={{ gap: theme.space.sm, marginBottom: theme.space.xl }}>
        <AppText variant="caption" color="textMuted">Тема</AppText>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Тема"
          style={[styles.group, { backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.md }]}
        >
          {THEME_OPTIONS.map((o, i) => {
            const checked = theme.preference === o.value;
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                onPress={() => theme.setPreference(o.value)}
                style={({ pressed }) => [
                  styles.row,
                  { paddingHorizontal: theme.space.lg, gap: theme.space.sm },
                  i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <AppText variant="body" style={styles.label}>{o.label}</AppText>
                {checked ? (
                  <View accessible={false} importantForAccessibility="no-hide-descendants">
                    <Ionicons name="checkmark" size={24} color={c.accentText} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ gap: theme.space.sm, marginBottom: theme.space.xl }}>
        <AppText variant="caption" color="textMuted">Чати</AppText>
        <View
          style={[
            styles.group, styles.row,
            { backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.md },
            { paddingHorizontal: theme.space.lg, paddingVertical: theme.space.sm, gap: theme.space.md },
          ]}
        >
          <View style={[styles.label, { gap: theme.space.xs }]}>
            <AppText variant="body">Показувати «Чекають на тебе»</AppText>
            <AppText variant="caption" color="textMuted">Згадки, питання й особисті повідомлення — над списком чатів.</AppText>
          </View>
          <Switch
            value={showWaiting}
            onValueChange={setShowWaiting}
            accessibilityLabel="Показувати «Чекають на тебе»"
            trackColor={{ false: c.fieldBorder, true: c.accent }}
            thumbColor={c.surface}
            ios_backgroundColor={c.fieldBorder}
          />
        </View>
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
  group: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { minHeight: minTouch, flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1 },
  pressed: { opacity: 0.6 },
  footer: { flexGrow: 1, justifyContent: 'flex-end' },
});

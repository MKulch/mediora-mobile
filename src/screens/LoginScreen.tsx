// MM-2 (Л5): екран входу; форма пароля — лише __DEV__. MM-4 (Л7): кнопка Google активна, одна спроба за раз.
// MM-5b (Л3–Л6): стиль Mediora — плитка, «Mediora», кнопка Google за правилами бренду; помилки оголошує читач екрана;
// «Назад» Android закриває форму пароля.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, BackHandler, Image, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { loginErrorText } from '../auth/messages';
import type { LoginResult } from '../auth/session';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Screen } from '../ui/Screen';

type Props = {
  sessionEnded: boolean;
  version: string;
  onLogin: (email: string, password: string) => Promise<LoginResult>;
  // null — людина скасувала вибір акаунта: без тексту.
  onGoogle: () => Promise<LoginResult | null>;
};

// iOS — оголошення; Android — accessibilityLiveRegion на контейнері (не дублюємо).
function useAnnounce(text: string | null) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

export function LoginScreen({ sessionEnded, version, onLogin, onGoogle }: Props) {
  const theme = useTheme();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'password' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [focused, setFocused] = useState<'email' | 'password' | null>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  useAnnounce(sessionEnded ? 'Сесію завершено. Увійди знову.' : null);
  useAnnounce(googleError);
  useAnnounce(error);

  useEffect(() => {
    if (!showPassword) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      setShowPassword(false);
      return true;
    });
    return () => sub.remove();
  }, [showPassword]);

  async function submit() {
    if (busy) return;
    setBusy('password');
    setError(null);
    const r = await onLogin(email.trim(), password);
    setBusy(null);
    if (!r.ok) setError(loginErrorText(r.error));
  }

  async function google() {
    if (busy) return;
    setBusy('google');
    setGoogleError(null);
    const r = await onGoogle();
    setBusy(null);
    if (r && !r.ok) setGoogleError(loginErrorText(r.error));
  }

  const c = theme.colors;
  const field = (name: 'email' | 'password') => [
    styles.input,
    {
      backgroundColor: c.surface,
      borderColor: focused === name ? c.accent : c.fieldBorder,
      borderRadius: theme.radius.md,
      paddingHorizontal: theme.space.md,
      color: c.text,
      fontSize: theme.type.body.fontSize,
    },
    theme.fontsLoaded ? { fontFamily: theme.type.body.fontFamily } : null,
  ];

  return (
    <Screen scroll keyboard>
      <View style={[styles.column, { gap: theme.space.lg }]}>
        <View style={styles.grow} />
        <View style={[styles.head, { gap: theme.space.sm }]}>
          <Image source={require('../../assets/brand/logo-tile.png')} style={styles.tile} accessible={false} />
          <AppText variant="title" accessibilityRole="header" style={styles.center}>Mediora</AppText>
          <AppText variant="body" color="textMuted" style={styles.center}>Робочий акаунт Медіори</AppText>
        </View>

        <View accessibilityLiveRegion="polite">
          {sessionEnded ? (
            <View style={[styles.notice, { backgroundColor: c.surface, borderColor: c.border, borderRadius: theme.radius.md, padding: theme.space.md }]}>
              <AppText color="warning" style={styles.center}>Сесію завершено. Увійди знову.</AppText>
            </View>
          ) : null}
        </View>

        <Button
          variant="google"
          label={busy === 'google' ? 'Входимо…' : 'Увійти через Google'}
          busy={busy === 'google'}
          disabled={busy !== null}
          onPress={() => void google()}
        />
        <View accessibilityLiveRegion="polite">
          {googleError ? <AppText color="danger" style={styles.center}>{googleError}</AppText> : null}
        </View>

        {__DEV__ ? (
          <View style={[styles.divider, { gap: theme.space.md }]}>
            <View style={[styles.line, { backgroundColor: c.border }]} />
            <AppText variant="caption" color="textMuted">або</AppText>
            <View style={[styles.line, { backgroundColor: c.border }]} />
          </View>
        ) : null}

        {__DEV__ && !showPassword ? (
          <Pressable accessibilityRole="button" onPress={() => setShowPassword(true)} style={styles.link}>
            <AppText color="accentText" style={styles.center}>Вхід паролем (розробка)</AppText>
          </Pressable>
        ) : null}

        {__DEV__ && showPassword ? (
          <View style={{ gap: theme.space.md }}>
            <TextInput
              style={field('email')}
              placeholder="Пошта"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Пошта"
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocused('email')}
              onBlur={() => setFocused(null)}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <TextInput
              ref={passwordRef}
              style={field('password')}
              placeholder="Пароль"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Пароль"
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocused('password')}
              onBlur={() => setFocused(null)}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
            />
            <Button
              label={busy === 'password' ? 'Входимо…' : 'Увійти'}
              busy={busy === 'password'}
              disabled={busy !== null}
              onPress={() => void submit()}
            />
            <View accessibilityLiveRegion="polite">
              {error ? <AppText color="danger" style={styles.center}>{error}</AppText> : null}
            </View>
          </View>
        ) : null}

        <View style={styles.grow} />
        <AppText variant="caption" color="textMuted" style={styles.center}>{`Версія ${version}`}</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { flexGrow: 1, width: '100%', maxWidth: 400, alignSelf: 'center' },
  grow: { flexGrow: 1 },
  head: { alignItems: 'center' },
  tile: { width: 64, height: 64 },
  center: { textAlign: 'center' },
  notice: { borderWidth: 1 },
  divider: { flexDirection: 'row', alignItems: 'center' },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  link: { minHeight: minTouch, justifyContent: 'center' },
  input: { borderWidth: 1, minHeight: minTouch },
});

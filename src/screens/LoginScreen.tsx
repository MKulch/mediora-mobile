// MM-2 (Л5): екран входу; форма пароля — лише __DEV__. MM-4 (Л7): кнопка Google активна, одна спроба за раз.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { loginErrorText } from '../auth/messages';
import type { LoginResult } from '../auth/session';

type Props = {
  sessionEnded: boolean;
  onLogin: (email: string, password: string) => Promise<LoginResult>;
  // null — людина скасувала вибір акаунта: без тексту.
  onGoogle: () => Promise<LoginResult | null>;
};

export function LoginScreen({ sessionEnded, onLogin, onGoogle }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'password' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);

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

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Mediora Mobile</Text>
      {sessionEnded ? <Text style={styles.notice}>Сесію завершено. Увійди знову.</Text> : null}
      <Text style={styles.text}>Увійди своїм акаунтом Медіори.</Text>

      <View style={styles.google}>
        <Pressable style={[styles.button, busy && styles.buttonDisabled]} onPress={google} disabled={busy !== null}>
          <Text style={busy ? styles.buttonTextDisabled : styles.buttonText}>
            {busy === 'google' ? 'Входимо…' : 'Увійти через Google'}
          </Text>
        </Pressable>
        {googleError ? <Text style={styles.error}>{googleError}</Text> : null}
      </View>

      {__DEV__ && !showPassword ? (
        <Pressable onPress={() => setShowPassword(true)}>
          <Text style={styles.link}>Вхід паролем (розробка)</Text>
        </Pressable>
      ) : null}

      {__DEV__ && showPassword ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Пошта"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
          />
          <TextInput
            style={styles.input}
            placeholder="Пароль"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
          />
          <Pressable style={[styles.button, busy && styles.buttonDisabled]} onPress={submit} disabled={busy !== null}>
            <Text style={busy ? styles.buttonTextDisabled : styles.buttonText}>{busy === 'password' ? 'Входимо…' : 'Увійти'}</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 24, fontWeight: '600', marginBottom: 12 },
  text: { marginBottom: 16, textAlign: 'center' },
  notice: { marginBottom: 12, textAlign: 'center', color: '#b45309' },
  google: { width: '100%', maxWidth: 360, marginBottom: 24 },
  link: { color: '#2563eb' },
  form: { width: '100%', maxWidth: 360, marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 24, alignItems: 'center' },
  buttonDisabled: { backgroundColor: '#e5e7eb' },
  buttonText: { color: '#fff', fontWeight: '600' },
  buttonTextDisabled: { color: '#9ca3af', fontWeight: '600' },
  error: { marginTop: 12, color: '#b91c1c', textAlign: 'center' },
});

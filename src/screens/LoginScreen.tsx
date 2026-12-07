// MM-2 (Л5): екран входу. Google — неактивна до МП-3; форма пароля — лише __DEV__.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { loginErrorText } from '../auth/messages';
import type { LoginResult } from '../auth/session';

type Props = {
  sessionEnded: boolean;
  onLogin: (email: string, password: string) => Promise<LoginResult>;
};

export function LoginScreen({ sessionEnded, onLogin }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await onLogin(email.trim(), password);
    setBusy(false);
    if (!r.ok) setError(loginErrorText(r.error));
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Mediora Mobile</Text>
      {sessionEnded ? <Text style={styles.notice}>Сесію завершено. Увійди знову.</Text> : null}
      <Text style={styles.text}>Увійди своїм акаунтом Медіори.</Text>

      <Pressable disabled style={[styles.button, styles.buttonDisabled]}>
        <Text style={styles.buttonTextDisabled}>Увійти через Google</Text>
      </Pressable>
      <Text style={styles.hint}>Вхід через Google на телефоні — скоро. Поки що працюй у Медіорі на сайті.</Text>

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
          <Pressable style={[styles.button, busy && styles.buttonDisabled]} onPress={submit} disabled={busy}>
            <Text style={busy ? styles.buttonTextDisabled : styles.buttonText}>{busy ? 'Входимо…' : 'Увійти'}</Text>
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
  hint: { marginTop: 8, marginBottom: 24, textAlign: 'center', color: '#666' },
  link: { color: '#2563eb' },
  form: { width: '100%', maxWidth: 360, marginTop: 8 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 24, alignItems: 'center' },
  buttonDisabled: { backgroundColor: '#e5e7eb' },
  buttonText: { color: '#fff', fontWeight: '600' },
  buttonTextDisabled: { color: '#9ca3af', fontWeight: '600' },
  error: { marginTop: 12, color: '#b91c1c', textAlign: 'center' },
});

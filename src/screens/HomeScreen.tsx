// MM-2 (Л5): головний екран — хто я (з /auth/me чи відповіді входу) і «Вийти».
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { User } from '../auth/session';

type Props = {
  user: User;
  devLine: string | null;
  onLogout: () => void;
};

export function HomeScreen({ user, devLine, onLogout }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Mediora Mobile</Text>
      <Text style={styles.name}>{user.name}</Text>
      <Text style={styles.email}>{user.email}</Text>
      <Pressable style={styles.button} onPress={onLogout}>
        <Text style={styles.buttonText}>Вийти</Text>
      </Pressable>
      {__DEV__ && devLine ? <Text style={styles.dev}>{devLine}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 24, fontWeight: '600', marginBottom: 16 },
  name: { fontSize: 18 },
  email: { color: '#666', marginBottom: 24 },
  button: { borderWidth: 1, borderColor: '#2563eb', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 24 },
  buttonText: { color: '#2563eb', fontWeight: '600' },
  dev: { marginTop: 24, color: '#666' },
});

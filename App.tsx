import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiError, request } from './src/api/http';

export default function App() {
  const [devLine, setDevLine] = useState<string | null>(null);

  useEffect(() => {
    if (!__DEV__) return;
    let alive = true;
    request('/api/status').then(
      () => { if (alive) setDevLine("Дев Медіори: зв'язок є"); },
      (e: unknown) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        if (alive) setDevLine(`Дев Медіори: немає зв'язку (${code})`);
      },
    );
    return () => { alive = false; };
  }, []);

  return (
    <View style={styles.container}>
      <Text>Mediora Mobile</Text>
      {__DEV__ && devLine ? <Text>{devLine}</Text> : null}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

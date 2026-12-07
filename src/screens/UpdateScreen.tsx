// MM-3 (Л5): екран «Онови застосунок» — 426 app_update_required (Медіора MOBILE.md §5.7).
// Текст — message сервера (правило 403). Кнопки «Відкрити магазин» поки немає — застосунку ще немає в магазинах.
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = {
  message: string | null;
  minVersion: string | null;
  currentVersion: string;
  canLogout: boolean;
  onRetry: () => void;
  onLogout: () => void;
};

export function UpdateScreen({ message, minVersion, currentVersion, canLogout, onRetry, onLogout }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Онови застосунок</Text>
      <Text style={styles.text}>{message ?? 'Онови застосунок, щоб продовжити.'}</Text>
      {minVersion ? (
        <Text style={styles.text}>{`Твоя версія — ${currentVersion}, потрібна — ${minVersion} або новіша.`}</Text>
      ) : null}
      <Text style={styles.hint}>Встанови нову версію Mediora Mobile і відкрий застосунок знову.</Text>
      <Pressable style={styles.button} onPress={onRetry}>
        <Text style={styles.buttonText}>Спробувати ще</Text>
      </Pressable>
      {canLogout ? (
        <Pressable style={[styles.button, styles.secondButton]} onPress={onLogout}>
          <Text style={styles.buttonText}>Вийти</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: { fontSize: 20, fontWeight: '600', marginBottom: 16 },
  text: { marginBottom: 12, textAlign: 'center' },
  hint: { marginBottom: 24, textAlign: 'center', color: '#6b7280' },
  button: { borderWidth: 1, borderColor: '#2563eb', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 24 },
  secondButton: { marginTop: 12 },
  buttonText: { color: '#2563eb', fontWeight: '600' },
});

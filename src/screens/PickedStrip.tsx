// MM-7g (Л8): вибране для надсилання — смужка плиток над полем вводу з «прибрати»; примітка про межу чи камеру.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Picked } from '../messenger/sendCore';
import { fileSize } from '../messenger/threadCore';
import { useTheme } from '../theme/ThemeProvider';
import { minTouch } from '../theme/tokens';
import { AppText } from '../ui/AppText';

export type PickNote = 'limit' | 'denied' | null;

const TILE = 64;

export function PickedStrip({ picked, note, onRemove }: { picked: Picked[]; note: PickNote; onRemove(uri: string): void }) {
  const theme = useTheme();
  const c = theme.colors;
  if (picked.length === 0 && note === null) return null;
  return (
    <View style={{ gap: theme.space.xs, paddingHorizontal: theme.space.md }}>
      {picked.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: theme.space.sm, paddingTop: theme.space.sm, paddingRight: theme.space.sm }}>
          {picked.map((p) => {
            const size = p.size !== null ? fileSize(p.size) : '';
            return (
              <View key={p.uri}>
                <View
                  accessible
                  accessibilityLabel={size ? `${p.name}, ${size}` : p.name}
                  style={[styles.tile, { borderRadius: theme.radius.sm, backgroundColor: c.surface, borderColor: c.border, padding: theme.space.xs }]}
                >
                  {p.mime.startsWith('image/') ? (
                    <Image source={{ uri: p.uri }} style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.sm }]} resizeMode="cover" />
                  ) : (
                    <>
                      <Ionicons name={p.mime.startsWith('video/') ? 'videocam-outline' : 'document-outline'} size={24} color={c.textMuted} />
                      <AppText variant="caption" color="textMuted" numberOfLines={1}>{p.name}</AppText>
                    </>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Прибрати ${p.name}`}
                  onPress={() => onRemove(p.uri)}
                  hitSlop={(minTouch - 20) / 2}
                  style={({ pressed }) => [styles.remove, pressed ? styles.pressed : null]}
                >
                  <Ionicons name="close-circle" size={20} color={c.text} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {note === 'limit' ? (
        <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite">Можна додати до 10 файлів.</AppText>
      ) : null}
      {note === 'denied' ? (
        <View style={{ gap: theme.space.xs }}>
          <AppText variant="caption" color="textMuted" accessibilityLiveRegion="polite">
            Немає доступу до камери. Дозволь його в налаштуваннях телефона.
          </AppText>
          <Pressable accessibilityRole="button" onPress={() => { void Linking.openSettings(); }}
            style={({ pressed }) => [styles.textButton, pressed ? styles.pressed : null]}>
            <AppText variant="label" color="accentText">Відкрити налаштування</AppText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: TILE, height: TILE, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  remove: { position: 'absolute', top: -8, right: -8 },
  textButton: { minHeight: minTouch, justifyContent: 'center', alignSelf: 'flex-start' },
  pressed: { opacity: 0.6 },
});

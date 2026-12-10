// MM-7f (Л9): фото на весь екран зі збільшенням жестами (iOS і Android) — gesture-handler 3 (API хуків) і reanimated 4.
// Щипок 1…4× відносно точки щипка, перетягування — лише коли збільшено (у межах країв), подвійний тап 1× ↔ 2,5×.
// При масштабі 1 перетягування вимкнене — гортання сторінок перегляду працює. Bearer — лише на Медіору (useMedioraImage).
import { Image, StyleSheet, View } from 'react-native';
import {
  GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useAttachmentPath } from '../media/attachmentPathContext';
import { useMedioraImage } from '../media/useMedioraImage';
import type { Attachment } from '../messenger/threadCore';

const MAX = 4;
const DOUBLE = 2.5;

// Зсув у межах країв: збільшене зображення не відʼїжджає за край екрана.
function clampT(v: number, s: number, size: number): number {
  'worklet';
  const max = (size * (s - 1)) / 2;
  return Math.min(max, Math.max(-max, v));
}

export function ZoomableImage({ f, width, height, label, onZoom }: {
  f: Attachment; width: number; height: number; label: string; onZoom(zoomed: boolean): void;
}) {
  const src = useMedioraImage(useAttachmentPath()(f.id, true));
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  // Стан на початок жесту.
  const s0 = useSharedValue(1);
  const tx0 = useSharedValue(0);
  const ty0 = useSharedValue(0);
  const fx0 = useSharedValue(0);
  const fy0 = useSharedValue(0);
  const zoomed = useSharedValue(false);

  const setZoom = (z: boolean) => {
    'worklet';
    if (zoomed.value === z) return;
    zoomed.value = z;
    scheduleOnRN(onZoom, z);
  };
  const reset = () => {
    'worklet';
    scale.value = withTiming(1);
    tx.value = withTiming(0);
    ty.value = withTiming(0);
    setZoom(false);
  };
  const settle = () => {
    'worklet';
    if (scale.value <= 1.01) { reset(); return; }
    tx.value = withTiming(clampT(tx.value, scale.value, width));
    ty.value = withTiming(clampT(ty.value, scale.value, height));
    setZoom(true);
  };

  const pinch = usePinchGesture({
    onActivate: (e) => {
      'worklet';
      s0.value = scale.value;
      tx0.value = tx.value;
      ty0.value = ty.value;
      fx0.value = e.focalX - width / 2;
      fy0.value = e.focalY - height / 2;
    },
    onUpdate: (e) => {
      'worklet';
      const s = Math.min(MAX, Math.max(1, s0.value * e.scale));
      // Точка під пальцями лишається під пальцями: t = f − s · (f0 − t0) / s0.
      tx.value = e.focalX - width / 2 - (s * (fx0.value - tx0.value)) / s0.value;
      ty.value = e.focalY - height / 2 - (s * (fy0.value - ty0.value)) / s0.value;
      scale.value = s;
    },
    onDeactivate: () => {
      'worklet';
      settle();
    },
  });

  const pan = usePanGesture({
    enabled: zoomed,
    onActivate: () => {
      'worklet';
      tx0.value = tx.value;
      ty0.value = ty.value;
    },
    onUpdate: (e) => {
      'worklet';
      tx.value = clampT(tx0.value + e.translationX, scale.value, width);
      ty.value = clampT(ty0.value + e.translationY, scale.value, height);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      if (scale.value > 1.01) { reset(); return; }
      scale.value = withTiming(DOUBLE);
      tx.value = withTiming(clampT(-(DOUBLE - 1) * (e.x - width / 2), DOUBLE, width));
      ty.value = withTiming(clampT(-(DOUBLE - 1) * (e.y - height / 2), DOUBLE, height));
      setZoom(true);
    },
  });

  // Колбеки жестів — ворклети (UI-потік): директива явно, не покладаємось на автодетект плагіна.
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <View accessible accessibilityLabel={label} style={[styles.clip, { width, height }]}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ width, height }, moved]}>
          {src ? <Image source={src} resizeMode="contain" style={{ width, height }} /> : null}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});

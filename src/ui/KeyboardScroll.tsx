// MM-9h (Л7): прокрутка з полями над клавіатурою — один спільний підхід для картки, нової форми й входу (Р про клавіатуру — STATE).
// Контейнер стискається на висоту клавіатури (useKeyboardInset — одне джерело, MM-7c2 / MM-9c), тож видиме ScrollView = над нею.
// Поле у фокусі (разом з блоком під ним: помилка, кнопки, підказки) і новий елемент прокручуються у видиме — revealTarget (ядро).
// Коли: відкрилась клавіатура / змінилась висота; onFocus поля (useRevealOnFocus); вміст виріс, поки поле в фокусі; явний reveal(ref).
// keyboardDismissMode типово НЕ ставиться: прокрутка картки не ховає клавіатуру.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps,
} from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { revealTarget } from './keyboardCore';
import { useKeyboardInset } from './useKeyboardInset';

type Measurable = {
  measureLayout?: (rel: unknown, ok: (x: number, y: number, w: number, h: number) => void, fail?: () => void) => void;
};
export type RevealRef = RefObject<ComponentRef<typeof View> | null>;

type Reveal = {
  reveal(target?: RevealRef | null): void;
  focused(block: RevealRef | null): void;
};

const RevealContext = createContext<Reveal | null>(null);

// Явний reveal(ref) для нового елемента без поля; поза KeyboardScroll — нічого.
export function useReveal(): (target?: RevealRef | null) => void {
  const ctx = useContext(RevealContext);
  return useCallback((target?: RevealRef | null) => { ctx?.reveal(target); }, [ctx]);
}

// onFocus для поля: блок (поле + те, що під ним) — у видиме. Поза KeyboardScroll — нічого, без помилок.
export function useRevealOnFocus(block?: RevealRef | null): () => void {
  const ctx = useContext(RevealContext);
  return useCallback(() => { ctx?.focused(block ?? null); }, [ctx, block]);
}

export function KeyboardScroll({ children, onLayout, onScroll, onContentSizeChange, keyboardShouldPersistTaps = 'handled', ...rest }:
  ScrollViewProps & { children?: ReactNode }) {
  const theme = useTheme();
  const kb = useKeyboardInset();
  const margin = theme.space.lg;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const kbRef = useRef(kb);
  kbRef.current = kb;
  // Останнє поле у фокусі і його блок: reveal() без цілі показує блок, поки фокус на тому самому полі.
  const last = useRef<{ input: unknown; block: RevealRef | null } | null>(null);

  const reveal = useCallback((target?: RevealRef | null) => {
    const sv = scrollRef.current;
    const inner = sv?.getInnerViewRef?.() as unknown;
    if (!sv || !inner) return;
    let node: Measurable | null = null;
    if (target?.current) node = target.current as unknown as Measurable;
    else {
      const input = TextInput.State.currentlyFocusedInput() as unknown;
      if (!input) return;
      const block = last.current && last.current.input === input ? last.current.block?.current : null;
      node = (block ?? input) as Measurable;
    }
    if (!node || typeof node.measureLayout !== 'function') return;
    try {
      node.measureLayout(inner, (_x, top, _w, height) => {
        const y = revealTarget({ top, height, scrollY: scrollY.current, viewH: viewH.current, margin });
        if (y === null) return;
        if (__DEV__) console.log('[reveal]', top, height, scrollY.current, viewH.current, y);
        scrollRef.current?.scrollTo({ y, animated: true });
      }, () => {});
    } catch {
      // Поле не в цьому ScrollView чи вимір не вдався — нічого.
    }
  }, [margin]);

  const later = useCallback((target?: RevealRef | null) => {
    requestAnimationFrame(() => reveal(target));
  }, [reveal]);

  const ctx = useMemo<Reveal>(() => ({
    reveal: later,
    focused: (block) => {
      last.current = { input: TextInput.State.currentlyFocusedInput() as unknown, block };
      later(block);
    },
  }), [later]);

  // (1) Клавіатура відкрилась чи змінила висоту — після кадру.
  useEffect(() => {
    if (kb > 0) later();
  }, [kb, later]);

  const layout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    const shrank = h < viewH.current;
    viewH.current = h;
    // Видиме стиснулось під клавіатуру вже після події клавіатури — показати поле ще раз.
    if (shrank && kbRef.current > 0) later();
    onLayout?.(e);
  };
  const scroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
    onScroll?.(e);
  };
  // (3) Вміст виріс (новий пункт посунув поле), поки клавіатура відкрита й поле в фокусі.
  const contentSize = (w: number, h: number) => {
    if (kbRef.current > 0 && TextInput.State.currentlyFocusedInput()) later();
    onContentSizeChange?.(w, h);
  };

  return (
    <RevealContext.Provider value={ctx}>
      <View style={[styles.fill, kb > 0 ? { paddingBottom: kb } : null]}>
        <ScrollView
          ref={scrollRef}
          {...rest}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          onLayout={layout}
          onScroll={scroll}
          scrollEventThrottle={16}
          onContentSizeChange={contentSize}
        >
          {children}
        </ScrollView>
      </View>
    </RevealContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});

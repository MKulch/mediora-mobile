import { useEffect, useState } from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keyboardPad } from './keyboardCore';

// MM-7c2 (Л2): висота клавіатури в dp (сховано → 0). Android edge-to-edge (SDK 58) вікно під клавіатуру
// не стискає, тож відступ ставить сам екран. iOS — події Will (рух разом з клавіатурою), Android — лише Did
// (повторна keyboardDidShow при зміні висоти — теж сюди).
// MM-9c (Л2): на Android до висоти додається нижня системна смуга (keyboardPad).
// enabled = false — без підписок (екран без поля вводу не перемальовується від клавіатури).
export function useKeyboardInset(enabled = true): number {
  const [height, setHeight] = useState(0);
  const bottom = useSafeAreaInsets().bottom;
  useEffect(() => {
    if (!enabled) return;
    const ios = Platform.OS === 'ios';
    const onShow = (e: KeyboardEvent) => {
      const h = e?.endCoordinates?.height;
      setHeight(typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : 0);
    };
    const onHide = () => setHeight(0);
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [enabled]);
  const pad = keyboardPad(Platform.OS, height, bottom);
  useEffect(() => {
    if (__DEV__ && enabled && height > 0) console.log('[kb]', height, bottom, pad);
  }, [enabled, height, bottom, pad]);
  return enabled ? pad : 0;
}

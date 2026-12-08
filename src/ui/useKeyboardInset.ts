import { useEffect, useState } from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';

// MM-7c2 (Л2): висота клавіатури в dp (сховано → 0). Android edge-to-edge (SDK 58) вікно під клавіатуру
// не стискає, тож відступ ставить сам екран. iOS — події Will (рух разом з клавіатурою), Android — лише Did.
// enabled = false — без підписок (екран без поля вводу не перемальовується від клавіатури).
export function useKeyboardInset(enabled = true): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ios = Platform.OS === 'ios';
    const onShow = (e: KeyboardEvent) => {
      const h = e?.endCoordinates?.height;
      setInset(typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : 0);
    };
    const onHide = () => setInset(0);
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [enabled]);
  return enabled ? inset : 0;
}

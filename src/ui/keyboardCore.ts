// MM-9c (Л2): відступ під клавіатуру — чисте ядро без RN.
// Android: RN дає висоту клавіатури БЕЗ нижньої системної смуги (ime − systemBars, ReactRootView.checkForKeyboardEvents),
// а вікно edge-to-edge лежить і під смугою — додаємо нижню безпечну зону. iOS — висота від низу екрана, як є.
export function keyboardPad(os: string, height: number, bottomInset: number): number {
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return 0;
  if (os === 'android') {
    const extra = typeof bottomInset === 'number' && Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;
    return height + extra;
  }
  return height;
}

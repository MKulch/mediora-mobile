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

// MM-9h (Л6): нова прокрутка, щоб блок [top, top + height] (координати вмісту) був у видимому [scrollY, scrollY + viewH]
// з відступом margin. Уже видно чи криві числа → null. Блок вищий за видиме → його верх.
export function revealTarget(p: { top: number; height: number; scrollY: number; viewH: number; margin: number }): number | null {
  const { top, height, scrollY, viewH, margin } = p;
  if (![top, height, scrollY, viewH, margin].every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
  if (viewH <= 0) return null;
  const h = Math.max(0, height);
  const m = Math.max(0, margin);
  const upTo = Math.max(0, top - m);
  if (h + 2 * m > viewH) return Math.abs(upTo - scrollY) < 1 ? null : upTo;
  if (top - m < scrollY) return upTo;
  if (top + h + m > scrollY + viewH) return top + h + m - viewH;
  return null;
}

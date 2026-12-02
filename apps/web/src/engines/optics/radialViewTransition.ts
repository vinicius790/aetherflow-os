export function triggerRadialViewTransition(
  updateFn: () => void,
  originX?: number,
  originY?: number
): void {
  if (typeof document === 'undefined') {
    updateFn();
    return;
  }
  const x = originX !== undefined ? `${originX}px` : '6%';
  const y = originY !== undefined ? `${originY}px` : '8%';
  document.documentElement.style.setProperty('--vt-x', x);
  document.documentElement.style.setProperty('--vt-y', y);

  const docAny = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (docAny.startViewTransition && !prefersReduced) {
    docAny.startViewTransition(() => {
      updateFn();
    });
  } else {
    updateFn();
  }
}

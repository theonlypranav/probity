import { flushSync } from 'react-dom';
/**
 * Changes the screen with a short browser-drawn transition. "screen" moves to another page, "soft" updates the same one.
 * Browsers without support, and people who ask for less motion, get the change at once.
 */
export async function smooth(change: () => void, kind: 'screen' | 'soft' = 'screen', after?: () => void): Promise<void> {
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { flushSync(change); after?.(); return; }
  document.documentElement.dataset.move = kind;
  const t = document.startViewTransition(() => { flushSync(change); after?.(); });
  t.ready.catch(() => {}); t.finished.catch(() => {}); // a newer change can cut this one short
  await t.updateCallbackDone;
}

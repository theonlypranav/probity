/** Set when the app is built for GitHub Pages, where there is no server at all. */
export const STATIC = process.env.NEXT_PUBLIC_STATIC === '1';
export const BASE = process.env.NEXT_PUBLIC_BASE || '';
/** True when vendors are kept in this browser: always on GitHub Pages, and elsewhere when no database is set up. */
export const where = { local: STATIC, drive: false };
let ready: Promise<void> | null = null;
async function findOut() {
  if (process.env.NEXT_PUBLIC_STATIC === '1') return;
  const r = await fetch('/api/mode', { cache: 'no-store' }); if (!r.ok) throw new Error('The server did not answer. Try again.');
  const m = await r.json(); where.local = !m.db; where.drive = m.drive;
  if (!m.db) (await import('./remote')).remote.ai = m.ai;
}
export async function api(url: string, init?: RequestInit): Promise<Response> {
  await (ready ??= findOut().catch((e) => { ready = null; throw e; }));
  return where.local ? (await import('./local')).local(url, init) : fetch(url, init);
}

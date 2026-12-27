/** Set when the app is built for GitHub Pages, where there is no server. */
export const STATIC = process.env.NEXT_PUBLIC_STATIC === '1';
export const BASE = process.env.NEXT_PUBLIC_BASE || '';
export async function api(url: string, init?: RequestInit): Promise<Response> {
  if (process.env.NEXT_PUBLIC_STATIC === '1') return (await import('./local')).local(url, init);
  return fetch(url, init);
}

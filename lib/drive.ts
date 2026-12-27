/** Lists and downloads files from a Google Drive folder that anyone with the link can open. Read only, with an API key kept on the server. */
import { MAX_BYTES, MAX_FILES, readableType } from './gather';
export const hasDrive = () => !!process.env.GOOGLE_DRIVE_KEY;
export interface DriveFile { id: string; name: string; skip?: string }
const ID = /^[A-Za-z0-9_-]{15,100}$/, API = 'https://www.googleapis.com/drive/v3/files', DOC = 'application/vnd.google-apps.document', FOLDER = 'application/vnd.google-apps.folder';

export function folderFrom(link: string): { id: string; key?: string } | null {
  try {
    const u = new URL(link.trim());
    if (u.protocol !== 'https:' || u.hostname !== 'drive.google.com') return null;
    const id = u.pathname.match(/\/folders\/([^/]+)/)?.[1] || (u.pathname === '/open' ? u.searchParams.get('id') : null) || '', key = u.searchParams.get('resourcekey') || undefined;
    return ID.test(id) ? { id, key: key && /^[\w-]{1,60}$/.test(key) ? key : undefined } : null;
  } catch { return null; }
}
const call = (path: string, q: Record<string, string>, keys?: string) => fetch(`${API}${path}?${new URLSearchParams({ ...q, supportsAllDrives: 'true', key: process.env.GOOGLE_DRIVE_KEY! })}`, { headers: keys ? { 'X-Goog-Drive-Resource-Keys': keys } : {}, signal: AbortSignal.timeout(20000) });

/** Everything in the folder, and in folders one level down. */
export async function listFolder(link: string): Promise<DriveFile[] | string> {
  const f = folderFrom(link);
  if (!f) return 'That is not a Google Drive folder link. It should look like drive.google.com/drive/folders/…';
  const list = async (id: string, key?: string) => {
    const r = await call('', { q: `'${id}' in parents and trashed = false`, fields: 'files(id,name,mimeType,size)', pageSize: '100', orderBy: 'name', includeItemsFromAllDrives: 'true' }, key && `${id}/${key}`);
    if (!r.ok) { console.error('Drive', r.status, (await r.text()).slice(0, 300)); throw new Error(String(r.status)); }
    return (await r.json()).files as { id: string; name: string; mimeType: string; size?: string }[];
  };
  try {
    const top = await list(f.id, f.key), subs = top.filter((x) => x.mimeType === FOLDER).slice(0, 5);
    const all = [...top.filter((x) => x.mimeType !== FOLDER), ...(await Promise.all(subs.map((x) => list(x.id)))).flat().filter((x) => x.mimeType !== FOLDER)];
    if (!all.length) return 'I found no files there. Check that the folder is not empty and is shared as "Anyone with the link".';
    return all.map((x, i) => { const name = x.mimeType === DOC ? `${x.name}.txt` : x.name; return { id: x.id, name: name.slice(0, 120), skip: i >= MAX_FILES ? `Only the first ${MAX_FILES} files are read` : !readableType(name) ? 'A type of file I cannot read' : Number(x.size || 0) > MAX_BYTES ? 'Larger than 4 MB' : undefined }; });
  } catch (e) { return ['404', '403'].includes((e as Error).message) ? 'I cannot open that folder. In Drive, set it to "Anyone with the link", then try again.' : 'Google Drive did not answer. Try again in a minute.'; }
}
export async function getDriveFile(id: string): Promise<Uint8Array | null> {
  if (!ID.test(id)) return null;
  const meta = await call(`/${id}`, { fields: 'mimeType,size' }); if (!meta.ok) return null;
  const m = await meta.json(); if (Number(m.size || 0) > MAX_BYTES) return null;
  const r = m.mimeType === DOC ? await call(`/${id}/export`, { mimeType: 'text/plain' }) : await call(`/${id}`, { alt: 'media' });
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer()); return b.length > MAX_BYTES ? null : b;
}

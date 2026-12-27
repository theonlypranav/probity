import { getDriveFile, hasDrive, listFolder } from '@/lib/drive';
import { tooMany } from '@/lib/limit';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
/** With {link}, lists a shared folder. With {id}, returns one file from it. */
export async function POST(req: Request) {
  if (!hasDrive()) return bad('Google Drive is not set up on this site yet. Choose the files from your computer instead.', 503);
  if (tooMany(req, 60)) return bad('Too many files at once. Wait a minute.', 429);
  const { link, id } = await req.json().catch(() => ({}));
  if (typeof id === 'string') { const b = await getDriveFile(id).catch(() => null); return b ? new Response(b as BodyInit, { headers: { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } }) : bad('That file could not be downloaded.', 404); }
  const files = await listFolder(String(link || '').slice(0, 500));
  return typeof files === 'string' ? bad(files) : Response.json({ files });
}

import { gatherFile, MAX_BYTES, readableType } from '@/lib/gather';
import { hasGemini } from '@/lib/gemini';
import { tooMany } from '@/lib/limit';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (!hasGemini()) return bad('No AI reader is set up.', 503);
  if (tooMany(req)) return bad('Too many files at once. Wait a minute.', 429);
  const f = (await req.formData()).get('file');
  if (!(f instanceof File) || f.size > MAX_BYTES || !readableType(f.name)) return bad('That file cannot be read.');
  return Response.json(await gatherFile(f.name.slice(0, 120), new Uint8Array(await f.arrayBuffer())));
}

import { hasGemini } from '@/lib/gemini';
import { tooMany } from '@/lib/limit';
import { readDocument } from '@/lib/read';
import type { Slot } from '@/lib/types';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (!hasGemini()) return bad('No AI reader is set up.', 503);
  if (tooMany(req)) return bad('Too many documents at once. Wait a minute.', 429);
  const fd = await req.formData(), f = fd.get('file'), slot = String(fd.get('slot')) as Slot;
  if (!(f instanceof File) || f.size > 4_000_000 || !['pan', 'gst', 'bank'].includes(slot) || !['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return bad('That file cannot be read.');
  return Response.json(await readDocument(slot, f.name.slice(0, 120), f.type, new Uint8Array(await f.arrayBuffer())));
}

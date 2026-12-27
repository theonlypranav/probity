import { instruct } from '@/lib/instruct';
import { tooMany } from '@/lib/limit';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (tooMany(req)) return bad('Too many instructions at once. Wait a minute.', 429);
  const { text, answers } = await req.json();
  return typeof text === 'string' && text.trim() ? Response.json(await instruct(text.slice(0, 500), answers || {})) : bad('Write an instruction first.');
}

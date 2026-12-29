import { hasGemini } from '@/lib/gemini';
import { postRulebook } from '@/lib/handlers';
import { tooMany } from '@/lib/limit';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (!hasGemini()) return bad('No AI reader is set up.', 503);
  return tooMany(req) ? bad('Too many files at once. Wait a minute.', 429) : postRulebook(req);
}

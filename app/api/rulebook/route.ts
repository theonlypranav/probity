import { postRulebook } from '@/lib/handlers';
import { tooMany } from '@/lib/limit';
import { bad } from '@/lib/upload';
export const maxDuration = 60;
export const POST = (req: Request) => (tooMany(req) ? bad('Too many files at once. Wait a minute.', 429) : postRulebook(req));

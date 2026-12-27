import '@/lib/samples-node';
import { postRun } from '@/lib/handlers';
export const maxDuration = 60;
export const POST = (req: Request) => postRun(req);

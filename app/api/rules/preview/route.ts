import { postPreview } from '@/lib/handlers';
export const maxDuration = 60;
export const POST = (req: Request) => postPreview(req);

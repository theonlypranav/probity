import '@/lib/samples-node';
import { postResubmit } from '@/lib/handlers';
export const maxDuration = 60;
type P = { params: Promise<{ id: string }> };
export const POST = async (req: Request, { params }: P) => postResubmit(req, (await params).id);

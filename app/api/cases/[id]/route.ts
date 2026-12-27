import { postAction } from '@/lib/handlers';
type P = { params: Promise<{ id: string }> };
export const POST = async (req: Request, { params }: P) => postAction(req, (await params).id);

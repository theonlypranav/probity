import { getUpload } from '@/lib/handlers';
export async function GET(_: Request, { params }: { params: Promise<{ id: string; slot: string }> }) { const { id, slot } = await params; return getUpload(id, slot); }

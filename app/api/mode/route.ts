import { hasGemini } from '@/lib/gemini';
import { hasDb } from '@/lib/store';
export const dynamic = 'force-dynamic';
export const GET = () => Response.json({ ai: hasGemini(), db: hasDb });

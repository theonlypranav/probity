import { hasGemini } from '@/lib/gemini';
import { hasDrive } from '@/lib/drive';
import { hasDb } from '@/lib/store';
export const dynamic = 'force-dynamic';
export const GET = () => Response.json({ ai: hasGemini(), db: hasDb, drive: hasDrive() });

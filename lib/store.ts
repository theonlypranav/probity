/** Where vendors and rules are kept: Supabase when its two settings exist, otherwise memory. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Rule, VendorCase } from './types';

export interface StoredFile { mime: string; b64: string }
interface Mem { cases: Map<string, VendorCase>; rules: Map<number, Rule>; files: Map<string, StoredFile> }
const g = globalThis as unknown as { __probity?: Mem };
const KEEP = 'probity-v2', browser = typeof window !== 'undefined';
function restore(): Mem {
  if (browser) try { const j = JSON.parse(localStorage.getItem(KEEP) || ''); return { cases: new Map(j.cases), rules: new Map(j.rules), files: new Map(j.files) }; } catch { /* nothing saved yet */ }
  return { cases: new Map(), rules: new Map(), files: new Map() };
}
const mem = () => (g.__probity ??= restore());
/** In the browser-only build, vendors survive a refresh. Large files may not fit, so they are dropped first. */
function persist() {
  if (!browser) return;
  const m = mem(), base = { cases: [...m.cases], rules: [...m.rules] };
  for (const files of [[...m.files], []]) try { localStorage.setItem(KEEP, JSON.stringify({ ...base, files })); return; } catch { /* try again without files */ }
}

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
const db: SupabaseClient | null = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
export const hasDb = !!db;
export const storeName = db ? 'Supabase' : browser ? 'this browser only' : 'memory';
const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new Error(`Database: ${r.error.message}`); return r.data; };

export async function listCases(): Promise<VendorCase[]> {
  const rows = db ? (ok(await db.from('probity_cases').select('data')) as { data: VendorCase }[]).map((r) => r.data) : [...mem().cases.values()];
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export async function getCase(id: string): Promise<VendorCase | null> {
  if (!db) return mem().cases.get(id) || null;
  return (ok(await db.from('probity_cases').select('data').eq('id', id).maybeSingle()) as { data: VendorCase } | null)?.data || null;
}
export async function saveCase(c: VendorCase) { if (db) ok(await db.from('probity_cases').upsert({ id: c.id, data: c, updated_at: c.updatedAt })); else { mem().cases.set(c.id, c); persist(); } }
export async function deleteCase(id: string) {
  if (db) { ok(await db.from('probity_files').delete().like('id', `${id}/%`)); ok(await db.from('probity_cases').delete().eq('id', id)); }
  else { mem().cases.delete(id); for (const k of mem().files.keys()) if (k.startsWith(`${id}/`)) mem().files.delete(k); persist(); }
}
export async function listRules(): Promise<Rule[]> {
  const rows = db ? (ok(await db.from('probity_rules').select('data')) as { data: Rule }[]).map((r) => r.data) : [...mem().rules.values()];
  return rows.sort((a, b) => a.id - b.id);
}
export async function saveRule(r: Rule) { if (db) ok(await db.from('probity_rules').insert({ id: r.id, data: r })); else { mem().rules.set(r.id, r); persist(); } }
export async function saveFile(id: string, f: StoredFile) { if (db) ok(await db.from('probity_files').upsert({ id, mime: f.mime, b64: f.b64 })); else { mem().files.set(id, f); persist(); } }
export async function getFile(id: string): Promise<StoredFile | null> { return db ? (ok(await db.from('probity_files').select('mime,b64').eq('id', id).maybeSingle()) as StoredFile | null) : mem().files.get(id) || null; }
export async function clearAll() {
  if (db) { ok(await db.from('probity_files').delete().neq('id', '')); ok(await db.from('probity_rules').delete().gt('id', 0)); ok(await db.from('probity_cases').delete().neq('id', '')); }
  else { g.__probity = { cases: new Map(), rules: new Map(), files: new Map() }; persist(); }
}

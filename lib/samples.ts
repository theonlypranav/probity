import raw from '@/data/samples.json';
import { BASE } from './api';
import type { Slot, VendorForm } from './types';
export interface Sample { key: string; hint: string; live: boolean; docs: Partial<Record<Slot, string>>; fix: Partial<Record<Slot, string>> | null; form: VendorForm }
export const SAMPLES = raw as unknown as Sample[];
export const getSample = (k?: string) => SAMPLES.find((s) => s.key === k);
export interface Upload { slot: Slot; fileName: string; mime: string; bytes: Uint8Array; url?: string }
type Loader = (key: string, file: string) => Promise<Uint8Array>;
let loader: Loader = async (key, file) => { const r = await fetch(`${BASE}/samples/${key}/${file}`); if (!r.ok) throw new Error('A test document could not be loaded.'); return new Uint8Array(await r.arrayBuffer()); };
/** The server reads test documents from disk. The browser downloads them. */
export const setLoader = (l: Loader) => { loader = l; };
export const loadDocs = (key: string, docs: Partial<Record<Slot, string>>): Promise<Upload[]> => Promise.all(Object.entries(docs).map(async ([slot, f]) => ({ slot: slot as Slot, fileName: f!, mime: 'application/pdf', url: `${BASE}/samples/${key}/${f}`, bytes: await loader(key, f!) })));

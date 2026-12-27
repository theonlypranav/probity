import type { Upload } from './samples';
import type { Slot, VendorForm } from './types';
const TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
export async function uploadsFrom(fd: FormData): Promise<Upload[] | string> {
  const out: Upload[] = []; let total = 0;
  for (const slot of ['pan', 'gst', 'bank'] as Slot[]) {
    const f = fd.get(slot);
    if (!(f instanceof File) || !f.size) continue;
    if (!TYPES.includes(f.type)) return `${f.name} is not a PDF or photo.`;
    total += f.size;
    out.push({ slot, fileName: f.name.slice(0, 120), mime: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  return total > 4_000_000 ? 'The files are too large. Keep them under 4 MB in total.' : out;
}
export function formFrom(raw: unknown): VendorForm | string {
  const r = (raw || {}) as Record<string, unknown>, s = (k: string) => String(r[k] ?? '').trim().slice(0, 120);
  if (!['sole', 'partnership', 'private'].includes(s('type'))) return 'Choose a business type.';
  if (!['IN', 'GB', 'US', 'AE', 'SG'].includes(s('country'))) return 'Choose a country.';
  if (!s('name')) return 'Enter the vendor name.';
  const spend = Number(String(r.spend ?? '').replace(/[^0-9.]/g, ''));
  return { name: s('name'), type: s('type') as VendorForm['type'], country: s('country') as VendorForm['country'], city: s('city'), pan: s('pan'), taxId: s('taxId'), account: s('account'), ifsc: s('ifsc'), spend: Number.isFinite(spend) ? spend : 0 };
}
export const bad = (message: string, status = 400) => Response.json({ message }, { status });

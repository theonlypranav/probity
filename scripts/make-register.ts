/** Builds data/register.json, the practice GST register, from the made-up vendors' own certificates. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readDocument } from '../lib/read';
import { clean } from '../lib/ids';
const CANCELLED: Record<string, string> = { '8-gst-cancelled': '14 August 2026' };
async function main() {
  const out: Record<string, object> = {};
  for (const root of ['public/samples', 'public/packs']) for (const dir of readdirSync(root).sort()) for (const f of ['gst-certificate.pdf', 'corrected-gst-certificate.pdf', 'scan0007.pdf']) {
    const p = `${root}/${dir}/${f}`; if (!existsSync(p)) continue;
    const { fields } = await readDocument('gst', f, 'application/pdf', new Uint8Array(readFileSync(p)), true);
    if (fields.gstin && fields.legalName) out[clean(fields.gstin)] = { legalName: fields.legalName, status: CANCELLED[dir] ? 'Cancelled' : 'Active', ...(CANCELLED[dir] ? { cancelledOn: CANCELLED[dir] } : {}) };
    else console.log('not read', p);
  }
  writeFileSync('data/register.json', JSON.stringify(out, null, 1) + '\n'); console.log(Object.keys(out).length, 'records');
}
main();

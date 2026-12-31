/** The GST state check, the practice register, bank codes, and the vendor's own page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../lib/engine';
import { gstCheckDigit } from '../lib/ids';
import { stateOf } from '../lib/places';
import type { VendorCase } from '../lib/types';
process.env.PACE_MS = '0';
const load = async () => { await import('../lib/samples-node'); return import('../lib/handlers'); };
const pdf = (p: string) => new File([readFileSync(`public/packs/${p}.pdf`)], p.split('/')[1] + '.pdf', { type: 'application/pdf' });
const post = (fd: FormData) => new Request('http://x', { method: 'POST', body: fd });
const last = async (r: Response): Promise<VendorCase> => { const t = await r.text(); assert.ok(r.ok, t); return JSON.parse(t.trim().split('\n').pop()!).case; };
async function start(p: string) {
  const h = await load(), one = new FormData(); await h.postReset(); one.set('file', pdf(`${p}/registration-form`));
  const { form } = await (await h.postForm(post(one))).json(), fd = new FormData(); fd.set('form', JSON.stringify(form));
  for (const [k, f] of [['pan', 'pan-card'], ['gst', 'gst-certificate'], ['bank', 'cancelled-cheque']]) fd.set(k, pdf(`${p}/${f}`));
  if (form.type === 'private') fd.set('inc', pdf(`${p}/certificate-of-incorporation`));
  return last(await h.postRun(post(fd)));
}
const fix = async (id: string, form: object, files: Record<string, string> = {}) => { const fd = new FormData(); fd.set('from', 'vendor'); fd.set('form', JSON.stringify(form)); for (const [k, f] of Object.entries(files)) fd.set(k, pdf(f)); return (await load()).postResubmit(post(fd), id); };
const G = (s: string) => { const x = s + 'AAZFK4418N1Z'; return x + gstCheckDigit(x); };

test('a GST number from another state stops, and the vendor can fix it', async () => {
  const c = await start('9-gst-other-state'); assert.equal(c.decision.owner, 'Vendor'); assert.match(c.decision.reason, /Karnataka.*Pune/);
  const n = await last(await fix(c.id, { taxId: G('27') }, { gst: '9-gst-other-state/corrected-gst-certificate' })); assert.equal(n.decision.status, 'Approved'); assert.equal(n.id, c.id);
});
test('a cancelled GST registration stops, and nobody can wave it through', async () => {
  const c = await start('8-gst-cancelled'); assert.equal(c.decision.owner, 'Vendor'); assert.match(c.decision.reason, /cancelled/);
  assert.equal((await (await load()).postAction(new Request('http://x', { method: 'POST', body: '{"kind":"approve_once"}' }), c.id)).status, 409);
});
test('the register catches a certificate in the wrong name, a made-up bank and a future company', async () => {
  const c = await start('1-clean-vendor'); assert.equal(c.decision.reason, 'Every check passed');
  const base = { id: 'x', form: c.form, docs: c.docs, others: [], rules: [] };
  assert.equal(evaluate({ ...base, register: { [c.form.taxId]: { legalName: 'Someone Else Private Limited', status: 'Active' } } }).decision.owner, 'Risk');
  assert.match(evaluate({ ...base, form: { ...c.form, ifsc: 'ZZZZ0999999' }, docs: c.docs.map((d) => (d.slot === 'bank' ? { ...d, fields: { ...d.fields, ifsc: 'ZZZZ0999999' } } : d)) }).decision.reason, /No bank/);
  assert.match(evaluate({ ...base, docs: c.docs.map((d) => (d.slot === 'inc' ? { ...d, fields: { ...d.fields, cin: 'U00000TN2090PTC000901' } } : d)) }).decision.reason, /company number/);
  const un = evaluate({ ...base, register: {} }); assert.equal(un.decision.status, 'Approved'); assert.match(un.decision.reason, /does not list it/);
});
test('the vendor page changes only what was asked for', async () => {
  const c = await start('5-wrong-document');
  assert.equal((await fix(c.id, { account: '99999999999' })).status, 400, 'an unasked change is ignored, so nothing changed');
  const n = await last(await fix(c.id, { account: '99999999999', name: 'Other Name' }, { bank: '5-wrong-document/corrected-cheque', pan: '1-clean-vendor/pan-card' }));
  assert.equal(n.form.account, c.form.account); assert.equal(n.form.name, c.form.name); assert.deepEqual(n.updates![0].changed, ['Bank proof']); assert.equal(n.decision.status, 'Approved');
  assert.equal((await fix(n.id, { account: '99999999999' })).status, 409, 'closed once nothing is needed');
});
test('the vendor page is closed while Risk is looking', async () => { const c = await start('6-shared-bank-account'); assert.equal(c.decision.owner, 'Risk'); assert.equal((await fix(c.id, { account: '123456789012' })).status, 409); });
test('cities map to states, and unknown ones are left alone', () => { assert.equal(stateOf('Pune'), '27'); assert.equal(stateOf('New Delhi'), '07'); assert.equal(stateOf('Kochi, Kerala'), '32'); assert.equal(stateOf('Margao'), '30'); assert.equal(stateOf('Smallville'), undefined); });

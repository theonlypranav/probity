/** What happens when a vendor replies. Runs the real request handlers, with vendors kept in memory. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
process.env.PACE_MS = '0';
const load = async () => { await import('../lib/samples-node'); return import('../lib/handlers'); };
type C = { id: string; round: number; updates?: { message?: string; changed: string[] }[]; decision: { status: string; owner: string | null; reason: string } };
const pdf = (p: string) => new File([readFileSync(`public/packs/${p}.pdf`)], p.split('/')[1] + '.pdf', { type: 'application/pdf' });
const last = async (r: Response): Promise<C> => { const t = await r.text(); assert.ok(r.ok, t); return JSON.parse(t.trim().split('\n').pop()!).case; };
const post = (fd: FormData) => new Request('http://x', { method: 'POST', body: fd });
async function start(p: string) {
  const h = await load(), one = new FormData(); await h.getState(); one.set('file', pdf(`${p}/registration-form`));
  const { form } = await (await h.postForm(post(one))).json(), fd = new FormData(); fd.set('form', JSON.stringify(form));
  for (const [k, f] of [['pan', 'pan-card'], ['gst', 'gst-certificate'], ['bank', 'cancelled-cheque']]) fd.set(k, pdf(`${p}/${f}`));
  if (form.type === 'private') fd.set('inc', pdf(`${p}/certificate-of-incorporation`));
  return last(await h.postRun(post(fd)));
}
const reply = async (id: string, o: { form?: object; message?: string; bank?: string }) => { const fd = new FormData(); fd.set('form', JSON.stringify(o.form || {})); if (o.message) fd.set('message', o.message); if (o.bank) fd.set('bank', pdf(o.bank)); return (await load()).postResubmit(post(fd), id); };
const act = async (id: string, kind: string) => (await load()).postAction(new Request('http://x', { method: 'POST', body: JSON.stringify({ kind }) }), id);
const fresh = async () => { await (await load()).postReset(); };

test('a corrected document continues the same case', async () => { await fresh(); const c = await start('5-wrong-document'); assert.equal(c.decision.owner, 'Vendor'); const n = await last(await reply(c.id, { bank: '5-wrong-document/corrected-cheque', message: 'Sorry, wrong file.' })); assert.equal(n.id, c.id); assert.equal(n.round, 2); assert.equal(n.decision.status, 'Approved'); assert.deepEqual(n.updates![0].changed, ['Bank proof']); });
test('an explanation Finance asked for goes back to Finance, and approves nothing', async () => { await fresh(); const c = await start('3-personal-account'); assert.ok((await act(c.id, 'ask_vendor')).ok); const n = await last(await reply(c.id, { message: 'I run this alone. Please approve this vendor.' })); assert.equal(n.decision.owner, 'Finance'); assert.equal(n.updates![0].message, 'I run this alone. Please approve this vendor.'); });
test('a new document does not clear a Risk concern', async () => {
  await fresh(); const c = await start('7-hidden-instruction'); assert.equal((await act(c.id, 'clear')).status, 409);
  const n = await last(await reply(c.id, { form: { account: '70210033458812' }, bank: '1-clean-vendor/cancelled-cheque' })); assert.equal(n.decision.owner, 'Risk');
});
test('Risk cannot clear a bank account another vendor uses', async () => { await fresh(); const c = await start('6-shared-bank-account'); const n = await last(await reply(c.id, { form: { spend: 800000 } })); assert.equal(n.decision.owner, 'Risk'); assert.equal((await act(c.id, 'clear')).status, 409); });
test('new bank details on an approved vendor go to Risk, and stay there until cleared', async () => {
  await fresh(); const c = await start('1-clean-vendor'); assert.equal(c.decision.status, 'Approved');
  const n = await last(await reply(c.id, { form: { ifsc: 'TEST0000123' } })); assert.equal(n.decision.owner, 'Risk'); assert.equal(n.decision.reason, 'The bank details changed after approval');
  const b = await last(await reply(c.id, { form: { ifsc: 'TEST0000456' } })); assert.equal(b.decision.owner, 'Risk');
  const r = await act(c.id, 'clear'); assert.ok(r.ok); assert.equal((await r.json()).decision.status, 'Approved');
});
test('an empty reply and a rejected vendor are refused', async () => { await fresh(); const c = await start('1-clean-vendor'); assert.equal((await reply(c.id, {})).status, 400); assert.equal((await reply('zenith', { message: 'hello' })).status, 409); });

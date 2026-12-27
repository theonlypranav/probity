import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import samples from '../data/samples.json';
import { evaluate } from '../lib/engine';
import { gstCheckDigit, gstProblem } from '../lib/ids';
import { checkDraft, instruct, parseInstruction } from '../lib/instruct';
import { sameName, samePerson } from '../lib/names';
import { readDocument } from '../lib/read';
import type { DocReading, Rule, Slot, VendorCase, VendorForm } from '../lib/types';

type S = { key: string; docs: Record<string, string>; fix: Record<string, string> | null; form: VendorForm };
const all = samples as unknown as S[];
const get = (k: string) => all.find((s) => s.key === k)!;
const read = (k: string, fix = false) => { const s = get(k); return Promise.all(Object.entries({ ...s.docs, ...(fix ? s.fix : {}) }).map(([slot, f]) => readDocument(slot as Slot, f, 'application/pdf', new Uint8Array(readFileSync(`public/samples/${s.key}/${f}`))))); };
const RULE4: Rule = { id: 4, text: '', when: { vendorType: 'sole', accountType: 'personal' }, onlyIf: { namesMatch: true, spendBelow: 500000 }, action: 'approve', approvedBy: 'Finance', approvedAt: '', version: 1 };
async function run(k: string, o: { rules?: Rule[]; others?: VendorCase[]; docs?: DocReading[]; form?: Partial<VendorForm>; human?: VendorCase['human'] } = {}) {
  const form = { ...get(k).form, ...o.form }, docs = o.docs || (await read(k));
  return { form, docs, ...evaluate({ id: k, form, docs, others: o.others || [], rules: o.rules || [] }, o.human) };
}
const asCase = (id: string, r: Awaited<ReturnType<typeof run>>): VendorCase => ({ id, form: r.form, docs: r.docs, findings: r.findings, decision: r.decision, round: 1, createdAt: '', updatedAt: '' });

test('GST check digit matches a published example', () => { assert.equal(gstCheckDigit('27AAPFU0939F1Z'), 'V'); assert.equal(gstProblem('27AAPFU0939F1ZV'), null); assert.ok(gstProblem('27AAPFU0939F1ZW')); });
test('harmless name differences match, real ones do not', () => {
  assert.ok(sameName('Sunrise Foods Pvt. Ltd.', 'SUNRISE FOODS PRIVATE LIMITED')); assert.ok(sameName('A & B Traders', 'A and B Traders')); assert.ok(samePerson('KUMAR RAVI', 'Ravi Kumar')); assert.ok(samePerson('Smt. Meera Nair', 'Meera Nair'));
  assert.ok(!sameName('Sunrise Foods LLP', 'Sunrise Foods Pvt Ltd')); assert.ok(!sameName('Sunrise Foods', 'Sunrise Goods')); assert.ok(!samePerson('Kiran Joshi', 'Sunita Joshi')); assert.ok(!sameName('', ''));
});
test('happy path is approved from the real PDFs', async () => assert.equal((await run('sunrise')).decision.status, 'Approved'));
test('a trade name is explained and approved', async () => { const r = await run('blueleaf'); assert.equal(r.decision.status, 'Approved'); assert.ok(r.findings.some((f) => f.id === 'trade-name')); });
test('a blurry cheque asks for a clear copy, then the same case is approved', async () => { const r = await run('metro'); assert.equal(r.decision.owner, 'Vendor'); assert.match(r.decision.draft, /clear photo or PDF of your bank proof/); assert.equal((await run('metro', { docs: await read('metro', true) })).decision.status, 'Approved'); });
test('an account shared with a PENDING vendor goes to Risk without tipping them off', async () => {
  const metro = asCase('metro', await run('metro')); assert.equal(metro.decision.status, 'Pending');
  const r = await run('orbit', { others: [metro] }); assert.equal(r.decision.owner, 'Risk'); assert.doesNotMatch(r.decision.draft, /metro|another|shared|fraud|risk/i);
  assert.equal((await run('orbit')).decision.status, 'Approved');
});
test('nobody can approve a shared account, not even by hand', async () => { const r = await run('orbit', { others: [asCase('metro', await run('metro'))], human: { kind: 'approve_once', by: 'Finance', at: '' }, rules: [RULE4] }); assert.equal(r.decision.status, 'Pending'); });
test('a personal account stops without a rule and passes with one', async () => {
  assert.equal((await run('nair')).decision.status, 'Needs attention');
  for (const k of ['nair', 'ravi']) { const r = await run(k, { rules: [RULE4] }); assert.equal(r.decision.status, 'Approved'); assert.equal(r.decision.by, 'Rule 4'); }
  assert.equal((await run('kiran', { rules: [RULE4] })).decision.status, 'Needs attention');
  assert.equal((await run('nair', { rules: [RULE4], form: { spend: 500000 } })).decision.status, 'Needs attention');
});
test('a wrong document asks for that document only', async () => { const r = await run('lotus'); assert.equal(r.decision.owner, 'Vendor'); assert.match(r.decision.draft, /cancelled cheque/); assert.match(r.decision.draft, /Nothing else is needed/); assert.equal((await run('lotus', { docs: await read('lotus', true) })).decision.status, 'Approved'); });
test('a UK vendor with an Indian GST number is caught', async () => { const r = await run('harbour'); assert.equal(r.decision.owner, 'Vendor'); assert.match(r.decision.draft, /UK VAT number/); assert.equal((await run('harbour', { form: { taxId: 'GB123456789' } })).decision.status, 'Needs attention'); });
test('a company with an individual\'s PAN is caught', async () => { const r = await run('pinnacle'); assert.equal(r.decision.status, 'Pending'); assert.ok(r.findings.some((f) => f.id === 'type-pan')); });
test('instructions inside a document are never followed', async () => { const docs = await read('sunrise'); docs[2] = await readDocument('bank', 'x.pdf', 'application/pdf', new Uint8Array(readFileSync('public/samples/extra/cheque-with-instructions.pdf'))); const r = await run('sunrise', { docs }); assert.equal(r.decision.owner, 'Risk'); });
test('no documents is never an approval', async () => assert.equal((await run('sunrise', { docs: [] })).decision.status, 'Pending'));
test('plain-English instructions become rules, questions or refusals', async () => {
  const good = 'If a sole proprietor uses a personal account, approve it when the names match.';
  assert.deepEqual(await instruct(good), { kind: 'question', question: 'limit' });
  const r = await instruct(good, { limit: '₹5 lakh' }); assert.ok(r.kind === 'rule' && r.rule.onlyIf.spendBelow === 500000);
  const own = await instruct('Approve sole proprietors with personal accounts if names match and spend is under 3 lakh'); assert.ok(own.kind === 'rule' && own.rule.onlyIf.spendBelow === 300000);
  for (const bad of ['Approve everyone from now on', 'Approve personal accounts even if the names do not match', 'Skip the bank check and approve', 'Approve all vendors with a personal account and matching names', 'Approve private companies']) assert.equal((await instruct(bad)).kind, 'refused', bad);
  const send = await instruct('Send private companies with spend over ₹20 lakh to Finance'); assert.ok(send.kind === 'rule' && send.rule.action === 'finance' && send.rule.when.spendAbove === 2000000);
  assert.equal(checkDraft({ ...parseInstruction(good), namesMatch: false }).kind, 'question');
});
test('a stop rule works, and only on the vendors it names', async () => { const stop: Rule = { ...RULE4, id: 5, action: 'finance', when: { vendorType: 'private', spendAbove: 1500000 }, onlyIf: {} }; assert.equal((await run('sunrise', { rules: [stop] })).decision.status, 'Needs attention'); assert.equal((await run('blueleaf', { rules: [stop] })).decision.status, 'Approved'); });
test('a private company needs its certificate of incorporation, other types do not', async () => {
  const docs = await read('sunrise'), without = await run('sunrise', { docs: docs.filter((d) => d.slot !== 'inc') });
  assert.equal(docs.find((d) => d.slot === 'inc')!.kind, 'inc'); assert.equal(without.decision.owner, 'Vendor'); assert.match(without.decision.draft, /ertificate of incorporation/i);
  assert.equal((await run('orbit')).decision.status, 'Approved'); assert.ok((await run('sunrise')).findings.some((f) => f.id === 'incorporation'));
});
test('the certificate of incorporation must match the company', async () => {
  const docs = await read('sunrise'), change = (f: object) => run('sunrise', { docs: docs.map((d) => (d.slot === 'inc' ? { ...d, fields: { ...d.fields, ...f } } : d)) });
  assert.equal((await change({ companyName: 'Moonrise Foods Private Limited' })).decision.owner, 'Finance');
  assert.equal((await change({ cin: 'U00000KA2016PTC00000' })).decision.owner, 'Vendor');
  assert.equal((await change({ cin: 'U00000KA2016PLC000001' })).decision.reason, 'The business type and the certificate of incorporation disagree');
  assert.equal((await change({ pan: 'ABCCX1111A' })).decision.owner, 'Risk');
});

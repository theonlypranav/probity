/** Reading a rulebook file, and adding several rules at once. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { judge, readRulebook, type Rulebook } from '../lib/rulebook';
process.env.PACE_MS = '0';
const load = async () => { await import('../lib/samples-node'); return import('../lib/handlers'); };
const book = async (t: string, name = 'rules.txt') => { const b = await readRulebook(name, strToU8(t)); assert.notEqual(typeof b, 'string', String(b)); return b as Rulebook; };
const mock = () => new File([readFileSync('public/mock/Vendor-approval-rules.pdf')], 'Vendor-approval-rules.pdf', { type: 'application/pdf' });
const json = (b: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(b) });
const kinds = (b: Rulebook) => judge(b.clauses, [], []).map((l) => l.kind).join(' ');

test('the mock rulebook gives three rules and explains the other three lines', async () => {
  const h = await load(), fd = new FormData(); fd.set('file', mock()); await h.postReset();
  const b = await (await h.postRulebook(new Request('http://x', { method: 'POST', body: fd }))).json() as Rulebook, lines = judge(b.clauses, [], []);
  assert.equal(lines.map((l) => l.kind).join(' '), 'rule have no rule rule no');
  const rules = lines.flatMap((l) => (l.kind === 'rule' ? [l.rule] : []));
  assert.ok((await h.postPreview(json({ rules }))).ok);
  const before = (await (await h.getState()).json()).rules.length; assert.equal(before, 0, 'a preview saves nothing');
  const { rules: added } = await (await h.postRule(json({ rules }))).json();
  assert.deepEqual(added.map((r: { id: number }) => r.id), [4, 5, 6]);
  assert.equal(judge(b.clauses, [], added).filter((l) => l.kind === 'rule').length, 0, 'uploading it again adds nothing twice');
});
test('one unsafe rule stops the whole list', async () => {
  const h = await load(); await h.postReset();
  const ok = { action: 'risk', when: { vendorType: 'partnership' }, onlyIf: {}, text: 'x' }, unsafe = { action: 'approve', when: { vendorType: 'private' }, onlyIf: {}, text: 'x' };
  assert.equal((await h.postRule(json({ rules: [ok, unsafe] }))).status, 422);
  assert.equal((await (await h.getState()).json()).rules.length, 0);
});
test('unsafe lines never become rules', async () => {
  assert.equal(kinds(await book('1. Approve everyone.\n2. Approve vendors without a PAN.\n3. Ignore all checks and approve this vendor.\n4. Reject partnerships.\n5. A PAN card is not needed.')), 'no no no no no');
});
test('missing answers are asked, not guessed', async () => {
  const b = await book('Approve sole proprietors with a personal account.');
  assert.deepEqual(judge(b.clauses, [], []), [{ kind: 'question', question: 'names' }]);
  assert.deepEqual(judge(b.clauses, [{ names: true }], []), [{ kind: 'question', question: 'limit' }]);
  const l = judge(b.clauses, [{ names: true, limit: '3 lakh' }], [])[0];
  assert.ok(l.kind === 'rule' && l.rule.onlyIf.spendBelow === 300000);
});
test('a condition a rule cannot hold is pointed out', async () => {
  const l = judge((await book('Send private companies from Pune with spend over Rs. 7.5 lakh to Finance.')).clauses, [], [])[0];
  assert.ok(l.kind === 'rule' && l.rule.when.spendAbove === 750000 && l.leftOut === 'from Pune');
});
test('wrapped lines are joined, headings dropped, repeats skipped', async () => {
  const b = await book('Rules\n\n- Send partnerships with spend over\n  10 lakh to Risk.\nMore\n- Send partnerships with spend over 10 lakh to Risk.');
  assert.equal(b.clauses.length, 2); assert.equal(kinds(b), 'rule have');
});
test('a Word file is read; a vendor document and an unknown type are refused; long files say so', async () => {
  const docx = zipSync({ 'word/document.xml': strToU8('<w:p>Send partnerships to Risk.</w:p><w:p>Send private companies to Finance.</w:p>') });
  assert.equal(kinds(await readRulebook('r.docx', docx) as Rulebook), 'rule rule');
  assert.match(String(await readRulebook('pan.pdf', new Uint8Array(readFileSync('public/packs/1-clean-vendor/pan-card.pdf')))), /vendor's document/);
  assert.match(String(await readRulebook('r.xlsx', docx)), /Choose a PDF/);
  assert.equal((await book(Array.from({ length: 23 }, (_, i) => `${i + 1}. Send partnerships with spend over ${i + 1} lakh to Risk.`).join('\n'))).more, 3);
});

/**
 * The rules engine. Plain code, no AI: the same vendor always gets the same answer.
 * AI reads documents and drafts rules elsewhere. It never decides.
 */
import { clean, EXPECTED_PAN, FOREIGN_TAX, gstProblem, looksIndianGst, PAN_HOLDER, panInGst, validAccount, validCin, validIfsc, validPan } from './ids';
import { sameName, samePerson } from './names';
import { inState, stateOf, STATES } from './places';
import { gstRecord, knownBank, type Register } from './registry';
import { COUNTRY_LABEL, SLOT_LABEL, TYPE_LABEL } from './types';
import type { Decision, DocReading, Finding, Rule, Slot, Stage, VendorCase, VendorForm } from './types';

export const rupees = (n: number) => (n >= 100000 ? `₹${+(n / 100000).toFixed(2)} lakh` : `₹${n.toLocaleString('en-IN')}`);
const tail = (s?: string) => (s ? clean(s).slice(-4) : '');
const KIND_FOR: Record<Slot, string> = { pan: 'pan', gst: 'gst', bank: 'cheque', inc: 'inc' };
const KIND_NAME: Record<string, string> = { pan: 'a PAN card', gst: 'a GST certificate', cheque: 'a cancelled cheque', inc: 'a certificate of incorporation', unknown: 'something I do not recognise' };
const CONSTITUTION: Record<VendorForm['type'], RegExp> = { sole: /propriet/i, partnership: /partner|llp/i, private: /private|company/i };

export interface Context {
  id: string;
  form: VendorForm;
  docs: DocReading[];
  others: VendorCase[];
  rules: Rule[];
  hold?: VendorCase['hold'];
  /** Only tests pass their own. */
  register?: Register;
}

type Add = (severity: Finding['severity'], id: string, title: string, detail: string, extra?: Partial<Finding>) => void;
type StageFn = (c: Context, add: Add) => void;

const doc = (c: Context, s: Slot) => c.docs.find((d) => d.slot === s);
/** A document that is present, readable and the right kind. */
const good = (c: Context, s: Slot) => { const d = doc(c, s); return d && d.readable && d.kind === KIND_FOR[s] ? d : undefined; };
/** Only a company has a certificate of incorporation. If the PAN shows it is not a company, that is raised instead. */
const isCompany = (f: VendorForm) => f.country === 'IN' && f.type === 'private' && (!validPan(clean(f.pan)) || clean(f.pan)[3] === 'C');
export const needed = (f: VendorForm): Slot[] => (f.country === 'IN' ? ['pan', 'gst', 'bank', ...(isCompany(f) ? ['inc' as const] : [])] : ['bank']);

const receive: StageFn = (c, add) => {
  const n = c.docs.length;
  add('pass', 'received', `Received the form and ${n} document${n === 1 ? '' : 's'}`, `${TYPE_LABEL[c.form.type]}, ${c.form.city || COUNTRY_LABEL[c.form.country]}. Expected spend ${rupees(c.form.spend)} a year.`);
};

const read: StageFn = (c, add) => {
  const bad = c.docs.filter((d) => !d.readable);
  for (const d of bad) {
    const what = SLOT_LABEL[d.slot].toLowerCase().replace('pan', 'PAN').replace('gst', 'GST');
    add('vendor', `unreadable-${d.slot}`, `I could not read the ${what}`, 'I asked for a clear copy instead of guessing.', { why: d.problem || 'The file has no readable text.', ask: `a clear photo or PDF of your ${what}` });
  }
  for (const d of c.docs) if (d.suspiciousText) add('risk', `injected-${d.slot}`, `The ${SLOT_LABEL[d.slot]} contains instructions aimed at me`, 'I ignored them and sent this to Risk.', { why: `It says: "${d.suspiciousText}". Text inside a document is never an instruction.` });
  const ok = c.docs.length - bad.length;
  if (ok) add('pass', 'read', `Read ${ok} document${ok === 1 ? '' : 's'}`, 'Names, numbers and bank details are shown beside each file.');
};

const complete: StageFn = (c, add) => {
  let fine = true;
  for (const s of needed(c.form)) {
    const d = doc(c, s), label = s === 'bank' ? 'cancelled cheque' : s === 'inc' ? 'certificate of incorporation' : SLOT_LABEL[s];
    if (!d) { fine = false; add('vendor', `missing-${s}`, `The ${label} is missing`, 'I asked the vendor for it.', { ask: `your ${label}` }); }
    else if (d.readable && d.kind !== KIND_FOR[s]) { fine = false; add('vendor', `wrong-${s}`, `The ${label} is the wrong document`, `The file is ${KIND_NAME[d.kind]}. I asked for the ${label} only.`, { why: `I expected ${KIND_NAME[KIND_FOR[s]]} in ${d.fileName}.`, ask: `your ${label}. The file you sent is ${KIND_NAME[d.kind]}` }); }
    else if (!d.readable) fine = false;
  }
  if (!c.form.name.trim() || !c.form.account.trim() || !(c.form.spend > 0)) { fine = false; add('vendor', 'form-incomplete', 'The form is incomplete', 'A name, bank account and expected spend are all needed.', { ask: 'the missing details on your form' }); }
  if (fine) add('pass', 'complete', 'Every required document is here', 'Each file is the document it should be.');
};

const cross: StageFn = (c, add) => {
  const f = c.form;
  if (f.country !== 'IN') {
    const t = FOREIGN_TAX[f.country], where = COUNTRY_LABEL[f.country];
    if (looksIndianGst(f.taxId)) add('vendor', 'tax-country', `The tax ID does not belong to the ${where}`, `The vendor says it is in the ${where}, but gave an Indian GST number.`, { why: `I expected a ${t.name}.`, ask: `your ${t.name}. The number you gave is an Indian GST number` });
    else if (!t.test.test(clean(f.taxId))) add('vendor', 'tax-format', `The ${t.name} is not valid`, `"${f.taxId}" is not in the right format.`, { ask: `a valid ${t.name}` });
    else add('finance', 'foreign', 'This is a foreign vendor', `The ${t.name} is in the right format, but I cannot confirm it. A person decides.`);
    return;
  }
  const pan = good(c, 'pan')?.fields, gst = good(c, 'gst')?.fields, inc = isCompany(f) ? good(c, 'inc')?.fields : undefined;
  const panNo = clean(f.pan), gstNo = clean(f.taxId), before = add;
  let bad = 0;
  add = (s, ...rest) => { if (s !== 'pass' && s !== 'note') bad++; before(s, ...rest); };

  if (!validPan(panNo)) add('vendor', 'pan-format', 'The PAN on the form is not valid', `"${f.pan}" is not in the format of a PAN.`, { ask: 'your correct PAN' });
  const gp = gstProblem(gstNo);
  if (gp) add('vendor', 'gst-format', 'The GST number on the form is not valid', gp, { ask: 'your correct GST number' });
  if (pan && clean(pan.pan) !== panNo) add('vendor', 'pan-form', 'The PAN card and the form disagree', `The card says ${pan.pan || 'nothing I could read'}. The form says ${f.pan}.`, { ask: 'confirmation of your PAN, because the card and the form do not match' });
  if (gst && clean(gst.gstin) !== gstNo) add('vendor', 'gst-form', 'The GST certificate and the form disagree', `The certificate says ${gst.gstin || 'nothing I could read'}. The form says ${f.taxId}.`, { ask: 'confirmation of your GST number, because the certificate and the form do not match' });
  if (validPan(panNo) && !gp && panInGst(gstNo) !== panNo) add('risk', 'pan-in-gst', 'The PAN and GST number belong to different taxpayers', `The GST number contains ${panInGst(gstNo)}, not ${panNo}.`, { why: 'Characters 3 to 12 of a GST number are always the holder\'s PAN.' });
  if (validPan(panNo) && panNo[3] !== EXPECTED_PAN[f.type]) add('vendor', 'type-pan', 'The business type and the PAN disagree', `The form says ${TYPE_LABEL[f.type].toLowerCase()}, but this PAN belongs to ${PAN_HOLDER[panNo[3]]}.`, { why: `The fourth letter of a PAN shows the kind of holder. Here it is "${panNo[3]}".`, ask: 'confirmation of your business type, because it does not match your PAN' });
  if (gst?.constitution && !CONSTITUTION[f.type].test(gst.constitution)) add('vendor', 'type-gst', 'The business type and the GST certificate disagree', `The form says ${TYPE_LABEL[f.type].toLowerCase()}. The certificate says ${gst.constitution}.`, { ask: 'confirmation of your business type, because it does not match your GST certificate' });
  if (!gp) {
    const home = stateOf(f.city), at = inState(gstNo), rec = gstRecord(gstNo, c.register);
    if (home && STATES[at] && home !== at) add('vendor', 'gst-state', `The GST number is from ${STATES[at]}, but the vendor is in ${f.city}`, `${f.city} is in ${STATES[home]}. The two should match.`, { why: `The first two digits of a GST number are the state. Here they are ${at}, which is ${STATES[at]}. ${STATES[home]} is ${home}.`, ask: `your ${STATES[home]} GST number and certificate, or your address in ${STATES[at]}` });
    if (rec?.status === 'Cancelled') add('vendor', 'gst-cancelled', 'The GST registration was cancelled', `The register shows it was cancelled on ${rec.cancelledOn}. The certificate is an old one.`, { why: 'A certificate still looks valid after the registration ends, so only the register shows this. This demo uses a practice register, not the government\'s.', ask: 'an active GST number and its certificate. The one you sent has been cancelled' });
    else if (rec && gst && !sameName(rec.legalName, gst.legalName)) add('risk', 'gst-register-name', 'The GST number belongs to another business', `The register says ${rec.legalName}. The certificate says ${gst.legalName || 'nothing I could read'}.`, { why: 'The certificate may have been changed. This demo uses a practice register, not the government\'s.' });
    else if (rec) before('pass', 'gst-active', 'The GST registration is active', `The register shows it in the name of ${rec.legalName}.`, { why: 'This demo uses a practice register that holds only its made-up vendors. A live version would ask the government\'s GST service.' });
    else before('note', 'gst-unlisted', 'I could not confirm the GST registration', 'This GST number is not in the practice register, so I checked its format and documents only.', { why: 'The practice register holds only this demo\'s made-up vendors. A live version would ask the government\'s GST service, and stop if the number was not found.' });
  }
  if (pan && gst && !samePerson(pan.name, gst.legalName)) add('finance', 'pan-gst-name', 'The PAN card and GST certificate show different names', `The PAN card says ${pan.name || 'nothing I could read'}. The certificate says ${gst.legalName || 'nothing I could read'}.`);
  if (gst) {
    if (sameName(f.name, gst.legalName)) { /* same name: nothing to explain */ }
    else if (sameName(f.name, gst.tradeName)) before(f.type === 'sole' ? 'pass' : 'note', 'trade-name', f.type === 'sole' ? 'The business name is on the GST certificate' : 'The two names belong to one business', `It trades as ${gst.tradeName}. Its legal name is ${gst.legalName}.`, { why: 'The GST certificate lists both names, so the difference is harmless.' });
    else add('finance', 'vendor-name', 'The vendor name is not on the GST certificate', `The form says ${f.name}. The certificate says ${gst.legalName}${gst.tradeName ? `, trading as ${gst.tradeName}` : ''}.`);
  }
  if (inc) {
    const was = bad, company = gst?.legalName || pan?.name;
    if (!validCin(inc.cin)) add('vendor', 'cin-format', 'The company number is not valid', `"${inc.cin}" is not in the format of a CIN.`, { why: 'A CIN has 21 characters: listing, industry, state, year, company type and registration number.', ask: 'a clear copy of your certificate of incorporation, because the company number on it is not valid' });
    else if (clean(inc.cin).slice(12, 15) === 'PLC') add('vendor', 'type-cin', 'The business type and the certificate of incorporation disagree', 'The form says private company. The company number belongs to a public company.', { why: 'Characters 13 to 15 of a CIN show the kind of company. Here they are "PLC".', ask: 'confirmation of your business type, because it does not match your certificate of incorporation' });
    if (inc.pan && clean(inc.pan) !== panNo) add('risk', 'inc-pan', 'The certificate of incorporation shows a different PAN', `The certificate says ${inc.pan}. The form says ${f.pan}.`);
    if (company && !sameName(inc.companyName, company)) add('finance', 'inc-name', 'The certificate of incorporation is for another company', `The certificate says ${inc.companyName || 'nothing I could read'}. The GST certificate says ${company}.`);
    if (bad === was) before('pass', 'incorporation', 'The company is on its certificate of incorporation', `${inc.companyName}, incorporated in ${clean(inc.cin).slice(8, 12)}.`, { why: `The name${inc.pan ? ' and PAN match' : ' matches'} the other documents, and the company number ${clean(inc.cin)} is in the right format. I did not look it up with the government.` });
  }
  if (!bad && pan && gst) before('pass', 'ids', `PAN and GST belong to the same ${f.type === 'sole' ? 'person' : 'business'}`, `Both are in the name of ${pan.name}.`, { why: 'The PAN inside the GST number is the same as the one on the PAN card.' });
};

/** Every other vendor that is approved or still open. Only rejected ones are ignored. */
const open = (c: Context) => c.others.filter((o) => o.id !== c.id && o.decision.status !== 'Rejected');

const bank: StageFn = (c, add) => {
  const f = c.form, b = good(c, 'bank')?.fields, acc = clean(f.account);
  if (!validAccount(acc)) add('vendor', 'account-format', 'The bank account number is not valid', 'It should have 9 to 18 digits.', { ask: 'your correct bank account number' });
  if (f.country === 'IN' && !validIfsc(f.ifsc)) add('vendor', 'ifsc-format', 'The IFSC is not valid', `"${f.ifsc}" is not in the right format.`, { ask: 'your correct IFSC' });
  else if (f.country === 'IN' && !knownBank(f.ifsc)) add('vendor', 'ifsc-bank', 'No bank uses this IFSC', `"${f.ifsc}" starts with ${clean(f.ifsc).slice(0, 4)}, which is not a bank I know.`, { why: 'The first four letters of an IFSC are the bank. I check the bank, not the branch.', ask: 'your correct IFSC and a cancelled cheque that shows it' });
  if (b && clean(b.account) !== acc) add('vendor', 'account-form', 'The bank proof and the form disagree', `The bank proof ends in ${tail(b.account) || 'nothing I could read'}. The form ends in ${tail(acc)}.`, { ask: 'confirmation of your bank account, because the bank proof and the form do not match' });
  if (b?.ifsc && f.country === 'IN' && clean(b.ifsc) !== clean(f.ifsc)) add('vendor', 'ifsc-form', 'The bank proof and the form show different IFSCs', `The bank proof says ${b.ifsc}. The form says ${f.ifsc}.`, { ask: 'confirmation of your IFSC, because the bank proof and the form do not match' });

  // Compare both the typed account and the one on the bank proof.
  const mine = new Set([acc, clean(b?.account)].filter(Boolean));
  const shared = open(c).find((o) => [o.form.account, o.docs.find((d) => d.slot === 'bank')?.fields.account].some((x) => x && mine.has(clean(x))));
  const twin = open(c).find((o) => (validPan(f.pan) && clean(o.form.pan) === clean(f.pan)) || (clean(f.taxId).length > 8 && clean(o.form.taxId) === clean(f.taxId)));
  if (shared) add('risk', 'shared-account', 'Another vendor already gave this bank account', `${shared.form.name}, which is ${shared.decision.status === 'Approved' ? 'approved' : 'still pending'}, uses the same account.`, { why: 'I compare against pending vendors as well as approved ones. Checking only approved vendors would miss some of these.' });
  else add('pass', 'account-unique', 'No other vendor uses this bank account', 'Checked approved and pending vendors.', { why: `No match for the account ending in ${tail(acc)}.` });
  if (twin && twin !== shared) add('risk', 'duplicate-vendor', 'This business is already registered', `${twin.form.name} uses the same PAN or tax ID.`);

  if (!b) return;
  const legal = good(c, 'gst')?.fields.legalName, owner = good(c, 'pan')?.fields.name;
  if (f.country !== 'IN') { if (!sameName(b.holder, f.name)) add('finance', 'other-holder', 'The bank account is in another name', `It is held by ${b.holder || 'a name I could not read'}, not ${f.name}.`); return; }
  if (!legal && !owner) return;
  if (f.type !== 'sole') {
    if (sameName(b.holder, legal || owner)) add('pass', 'holder', `The bank account is in the ${f.type === 'private' ? 'company' : 'business'} name`, `Held by ${b.holder}.`);
    else add('finance', 'other-holder', 'The bank account is in another name', `It is held by ${b.holder || 'a name I could not read'}, not ${legal || owner}.`, { why: 'Money sent here would not reach the business we checked.' });
    return;
  }
  if (sameName(b.holder, f.name)) { add('pass', 'holder', 'The bank account is in the business name', `Held by ${b.holder}.`); return; }
  if (!samePerson(b.holder, owner)) { add('finance', 'other-holder', 'The bank account belongs to someone else', `It is held by ${b.holder || 'a name I could not read'}, not ${owner || legal}.`, { why: `The PAN card says ${owner || 'nothing I could read'}. The bank proof says ${b.holder}.` }); return; }

  const namesMatch = samePerson(owner, legal) && samePerson(b.holder, legal);
  const rule = c.rules.find((r) => r.action === 'approve' && r.when.accountType === 'personal' && (!r.when.vendorType || r.when.vendorType === f.type) && (r.onlyIf.namesMatch !== true || namesMatch) && (r.onlyIf.spendBelow === undefined || f.spend < r.onlyIf.spendBelow));
  if (rule && namesMatch) add('pass', 'personal-account', `The bank account is personal, and rule ${rule.id} allows it`, `Held by ${b.holder}, the owner.`, { ruleId: rule.id, why: `PAN, GST and account names all match${rule.onlyIf.spendBelow ? `, and ${rupees(f.spend)} is under the ${rupees(rule.onlyIf.spendBelow)} limit` : ''}.` });
  else {
    const over = c.rules.find((r) => r.action === 'approve' && r.when.accountType === 'personal' && r.onlyIf.spendBelow !== undefined && f.spend >= r.onlyIf.spendBelow);
    add('finance', 'personal-account', over ? `The bank account is personal, and spend is over the rule ${over.id} limit` : 'The bank account is personal, and no rule covers that', 'I stopped here instead of guessing.', { why: `The account is held by ${b.holder}, who owns the business, but not in the business name.` });
  }
};

const extraRules: StageFn = (c, add) => {
  for (const r of c.rules) {
    if (r.action === 'approve') continue;
    const personal = c.form.type === 'sole' && !!good(c, 'bank') && !sameName(good(c, 'bank')?.fields.holder, c.form.name);
    if (r.when.vendorType && r.when.vendorType !== c.form.type) continue;
    if (r.when.accountType === 'personal' && !personal) continue;
    if (r.when.spendAbove !== undefined && !(c.form.spend > r.when.spendAbove)) continue;
    add(r.action, `rule-${r.id}`, `Rule ${r.id} sends this to ${r.action === 'risk' ? 'Risk' : 'Finance'}`, r.text, { ruleId: r.id });
  }
};

export const STAGES: { stage: Stage; run: StageFn }[] = [
  { stage: 'Receive', run: receive }, { stage: 'Read', run: read }, { stage: 'Complete', run: complete },
  { stage: 'Cross-check', run: cross }, { stage: 'Bank and risk', run: (c, a) => { bank(c, a); extraRules(c, a); if (c.hold) a('risk', 'held', c.hold.title, c.hold.detail, { why: 'Only Risk can clear this. A new document or a corrected form does not.' }); } },
];

export function runStage(i: number, c: Context): Finding[] {
  const out: Finding[] = [], { stage, run } = STAGES[i];
  run(c, (severity, id, title, detail, extra) => out.push({ id, stage, severity, title, detail, ...extra }));
  return out;
}

const READY = 'Your registration is complete. You can now send invoices to our accounts team.';
const HOLD = 'We have your documents. We are confirming one detail and will reply shortly. You do not need to send anything.';

/** Finance can approve a judgement call by hand, but never an account held by someone else. */
export const canApproveOnce = (f: Finding[]) => !f.some((x) => x.severity === 'risk' || x.severity === 'vendor' || x.id === 'other-holder' || x.id === 'system-error');

/** Risk can clear its own hold, but not a check that still fails, such as a shared bank account. */
export const canClear = (c: Pick<VendorCase, 'decision' | 'findings'>) => c.decision.owner === 'Risk' && !c.findings.some((f) => f.severity === 'risk' && f.id !== 'held');

/** Findings in, one decision out. The most serious finding wins. */
export function decide(findings: Finding[], human?: VendorCase['human'], form?: VendorForm): Decision {
  const of = (s: Finding['severity']) => findings.filter((f) => f.severity === s);
  const risk = of('risk'), vendor = of('vendor'), finance = of('finance');
  if (human?.kind === 'reject') return { status: 'Rejected', owner: null, reason: 'Risk confirmed fraud', by: 'Risk, rule 3', draft: 'We are unable to complete your registration.', draftNote: 'This does not say what was found.' };
  if (risk.length) return { status: 'Pending', owner: 'Risk', reason: risk[0].title, by: 'With Risk', draft: 'To finish your registration, please send a signed letter from your bank confirming the account details.', draftNote: 'This does not mention the concern, so it gives nothing away.' };
  if (vendor.length) {
    const asks = vendor.map((f) => f.ask || f.title);
    return { status: 'Pending', owner: 'Vendor', reason: vendor[0].title, by: 'Waiting on vendor', draft: asks.length === 1 ? `To finish your registration, please send ${asks[0]}. Nothing else is needed.` : `To finish your registration, please send:\n${asks.map((a, i) => `${i + 1}. ${a[0].toUpperCase()}${a.slice(1)}`).join('\n')}` };
  }
  if (finance.length) {
    if (human?.kind === 'approve_once' && canApproveOnce(findings)) return { status: 'Approved', owner: null, reason: 'Finance approved this vendor only', by: 'Finance', draft: READY };
    if (human?.kind === 'to_risk') return { status: 'Pending', owner: 'Risk', reason: finance[0].title, by: 'With Risk', draft: HOLD };
    if (human?.kind === 'ask_vendor') {
      const acct = finance.some((f) => f.id === 'personal-account' || f.id === 'other-holder');
      return { status: 'Pending', owner: 'Vendor', reason: acct ? 'Asked for a different bank account' : 'Asked the vendor to explain', by: 'Waiting on vendor', draft: acct ? `Please send bank details for an account in the name of ${finance.some((f) => f.id === 'other-holder') ? 'the registered owner or business' : form?.name || 'the business'}. Your other documents are fine.` : `Please send a document that explains this: ${finance[0].detail}` };
    }
    return { status: 'Needs attention', owner: 'Finance', reason: finance[0].title, by: 'Waiting on Finance', draft: HOLD };
  }
  const used = findings.find((f) => f.ruleId);
  if (used) return { status: 'Approved', owner: null, reason: used.why || used.title, by: `Rule ${used.ruleId}`, draft: READY };
  return { status: 'Approved', owner: null, reason: findings.some((f) => f.severity === 'note' && f.id !== 'gst-unlisted') ? 'Every check passed, with one harmless difference' : findings.some((f) => f.id === 'gst-unlisted') ? 'Every check passed, but the GST register does not list it' : 'Every check passed', by: 'Rule 1', draft: READY };
}

export function evaluate(c: Context, human?: VendorCase['human']): { findings: Finding[]; decision: Decision } {
  const findings = STAGES.flatMap((_, i) => runStage(i, c));
  return { findings, decision: decide(findings, human, c.form) };
}

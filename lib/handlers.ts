import { SLOT_LABEL } from './types';
/** Every request the screens can make. The server routes and the browser-only build both use these. */
import results from '@/data/test-results.json';
import { asksFor } from './asks';
import { canApproveOnce, canClear, evaluate } from './engine';
import { hasGemini } from './gemini';
import { impact } from './impact';
import { instruct, validRule, type DraftRule } from './instruct';
import { getSample, loadDocs, reset, streamRun } from './pipeline';
import { formFromText, pdfText } from './read';
import { MAX_BYTES } from './gather';
import { remote } from './remote';
import { MAX_RULES, readRulebook } from './rulebook';
import { SAMPLES } from './samples';
import { getCase, getFile, listCases, listRules, saveCase, saveRule, storeName } from './store';
import type { HumanAction, Rule } from './types';
import { bad, formFrom, uploadsFrom } from './upload';

const isJson = (r: Request) => (r.headers.get('content-type') || '').includes('json');

export async function getState() {
  let cases = await listCases();
  if (!cases.length) { await reset(); cases = await listCases(); }
  return Response.json({ cases, rules: await listRules(), samples: SAMPLES.map(({ key, hint, live, form, fix }) => ({ key, hint, live, name: form.name, hasFix: !!fix })), mode: { reader: hasGemini() || remote.ai ? 'Gemini' : 'the text inside each PDF', store: storeName }, results });
}
export async function postReset() { await reset(); return Response.json({ ok: true }); }

export async function postRun(req: Request) {
  const id = crypto.randomUUID().slice(0, 8);
  if (isJson(req)) {
    const s = getSample((await req.json()).sample);
    return s ? streamRun({ id, form: s.form, uploads: await loadDocs(s.key, s.docs), sample: s.key }) : bad('That test vendor does not exist.', 404);
  }
  const fd = await req.formData();
  let raw: unknown; try { raw = JSON.parse(String(fd.get('form'))); } catch { return bad('The form could not be read.'); }
  const form = formFrom(raw), uploads = await uploadsFrom(fd);
  if (typeof form === 'string') return bad(form);
  if (typeof uploads === 'string') return bad(uploads);
  return streamRun({ id, form, uploads });
}

/** Reads a registration form PDF so the details do not have to be typed. The vendor can still correct them. */
export async function postForm(req: Request) {
  const f = (await req.formData()).get('file');
  if (!(f instanceof File) || f.type !== 'application/pdf' || f.size > 4_000_000) return bad('Choose a registration form PDF under 4 MB.');
  const form = formFromText(await pdfText(new Uint8Array(await f.arrayBuffer())));
  return form ? Response.json({ form }) : bad('That is not a registration form I can read. Type the details instead.', 422);
}

export async function postAction(req: Request, id: string) {
  const c = await getCase(id), kind = (await req.json()).kind as HumanAction['kind'];
  if (!c) return bad('That vendor does not exist.', 404);
  const finance = c.decision.owner === 'Finance';
  const allowed = kind === 'clear' ? canClear(c) : kind === 'reject' ? c.decision.owner === 'Risk' : kind === 'approve_once' ? finance && canApproveOnce(c.findings) : ['ask_vendor', 'to_risk'].includes(kind) && finance;
  if (!allowed) return bad('That is not allowed for this vendor.', 409);
  const human: HumanAction = { kind, by: kind === 'reject' || kind === 'clear' ? 'Risk' : 'Finance', at: new Date().toISOString() };
  const [others, rules] = await Promise.all([listCases(), listRules()]);
  const hold = kind === 'clear' ? undefined : c.hold;
  const next = { ...c, human, hold, ...evaluate({ id: c.id, form: c.form, docs: c.docs, others, rules, hold }, human), updatedAt: human.at };
  await saveCase(next);
  return Response.json(next);
}

const FIELD: Record<string, string> = { name: 'vendor name', type: 'business type', country: 'country', city: 'city', pan: 'PAN', taxId: 'GST number or tax ID', account: 'bank account number', ifsc: 'IFSC', spend: 'yearly spend' };

/** The vendor replies: a message, corrected details, new documents, or any mix. The same case continues. */
export async function postResubmit(req: Request, id: string) {
  const c = await getCase(id);
  if (!c) return bad('That vendor does not exist.', 404);
  if (c.decision.status === 'Rejected') return bad('This vendor was rejected, so the case is closed.', 409);
  let form = c.form, uploads, message = '';
  if (isJson(req)) {
    const s = getSample(c.sample);
    if (!s?.fix) return bad('There is no sample correction for this vendor.');
    uploads = await loadDocs(s.key, s.fix);
  } else {
    const fd = await req.formData(); let raw: unknown; try { raw = JSON.parse(String(fd.get('form'))); } catch { return bad('The form could not be read.'); }
    const f = formFrom({ ...c.form, ...(raw as object) }), u = await uploadsFrom(fd);
    if (typeof f === 'string') return bad(f);
    if (typeof u === 'string') return bad(u);
    form = f; uploads = u; message = String(fd.get('message') || '').trim().slice(0, 1000);
    if (fd.get('from') === 'vendor') {
      // The vendor's own page can change only what was asked for, whatever is sent.
      const asks = asksFor(c); if (!asks.length) return bad('Nothing is needed from you right now.', 409);
      const keys = asks.flatMap((a) => a.fields), slots = asks.flatMap((a) => a.slots);
      form = { ...c.form, ...Object.fromEntries(keys.map((k) => [k, f[k]])) }; uploads = u.filter((x) => slots.includes(x.slot));
      const same = keys.every((k) => String(form[k] ?? '').trim() === String(c.form[k] ?? '').trim());
      if (same && !uploads.length && (keys.length || slots.length)) return bad('Nothing has changed yet. Correct a detail or add the document first.');
    }
  }
  const edited = (Object.keys(FIELD) as (keyof typeof form)[]).filter((k) => String(form[k] ?? '').trim() !== String(c.form[k] ?? '').trim());
  const changed = [...edited.map((k) => FIELD[k]), ...uploads.map((u) => SLOT_LABEL[u.slot])];
  if (!changed.length && !message) return bad('Add the message, a document or a corrected detail first.');
  const at = new Date().toISOString(), updates = [...(c.updates || []), { at, message: message || undefined, changed, was: c.decision.status, wasReason: c.decision.reason }];

  if (!changed.length) {
    // Words alone change no check. If Finance had asked for an explanation, the case goes back to Finance to read it.
    const human = c.human?.kind === 'ask_vendor' ? undefined : c.human;
    const [others, rules] = await Promise.all([listCases(), listRules()]);
    const next = { ...c, human, updates, ...evaluate({ id: c.id, form: c.form, docs: c.docs, others, rules, hold: c.hold }, human), updatedAt: at };
    await saveCase(next);
    return new Response(JSON.stringify({ t: 'done', case: next }) + '\n', { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
  }
  // A vendor cannot clear a Risk concern, or swap an approved bank account, just by sending something new.
  const approvedBefore = updates.some((u) => u.was === 'Approved'), bankChanged = edited.some((k) => k === 'account' || k === 'ifsc') || uploads.some((u) => u.slot === 'bank');
  const hold = c.hold || (c.decision.owner === 'Risk' ? { title: 'Risk has not cleared the earlier concern', detail: `It was: ${c.decision.reason}.` } : approvedBefore && bankChanged ? { title: 'The bank details changed after approval', detail: 'Risk must confirm this by calling the vendor on a number already on file.' } : undefined);
  return streamRun({ id: c.id, sample: c.sample, form, uploads, keep: c.docs.filter((d) => !uploads.some((u) => u.slot === d.slot)), round: c.round + 1, createdAt: c.createdAt, hold, updates });
}

export async function getUpload(id: string, slot: string) {
  const f = await getFile(`${id}/${slot}`);
  return f ? new Response(Uint8Array.from(atob(f.b64), (x) => x.charCodeAt(0)), { headers: { 'content-type': f.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=60' } }) : new Response('Not found', { status: 404 });
}

export async function postPreview(req: Request) {
  const { text, limit, names, rules: many } = await req.json();
  const effect = async (add: DraftRule[]) => { const [cases, rules] = await Promise.all([listCases(), listRules()]); return { changes: impact(cases, rules, add), checked: cases.length }; };
  if (Array.isArray(many)) return many.length <= MAX_RULES && many.every(validRule) ? Response.json(await effect(many)) : bad('One of those rules would break a fixed limit.', 422);
  if (typeof text !== 'string' || !text.trim()) return bad('Write an instruction first.');
  const r = await instruct(text, { limit, names });
  return Response.json(r.kind === 'rule' ? { ...r, ...(await effect([r.rule])) } : r);
}

/** Reads a rulebook file. It only reads: the person picks what to add, and postRule saves it. */
export async function postRulebook(req: Request) {
  const f = (await req.formData()).get('file');
  if (!(f instanceof File) || !f.size || f.size > MAX_BYTES) return bad('Choose a rulebook file under 4 MB.');
  const book = await readRulebook(f.name.slice(0, 120), new Uint8Array(await f.arrayBuffer()));
  return typeof book === 'string' ? bad(book, 422) : Response.json(book);
}

/** Finance approves one rule, or several from a file. They are saved, then applied to vendors that are still open. Past approvals stay. */
export async function postRule(req: Request) {
  const body = await req.json(), drafts = (Array.isArray(body.rules) ? body.rules : [body.rule]) as DraftRule[];
  if (!drafts.length || drafts.length > MAX_RULES || !drafts.every(validRule)) return bad('That rule would break a fixed limit.', 422);
  const [cases, rules] = await Promise.all([listCases(), listRules()]);
  const now = new Date().toISOString(), first = Math.max(3, ...rules.map((r) => r.id)) + 1;
  const added: Rule[] = drafts.map((d, i) => ({ action: d.action, when: d.when, onlyIf: d.onlyIf, text: d.text.slice(0, 240), id: first + i, approvedBy: 'Finance', approvedAt: now, version: 1 }));
  const changes = impact(cases, rules, drafts);
  for (const r of added) await saveRule(r);
  for (const ch of changes) {
    const c = cases.find((x) => x.id === ch.id)!;
    if (c.decision.status === 'Approved' || c.decision.status === 'Rejected') continue;
    const next = evaluate({ id: c.id, form: c.form, docs: c.docs, others: cases, rules: [...rules, ...added], hold: c.hold }, c.human);
    await saveCase({ ...c, ...next, settledByRule: next.findings.find((f) => f.ruleId && f.ruleId >= first)?.ruleId ?? first, updatedAt: now });
  }
  return Response.json({ rule: added[0], rules: added });
}

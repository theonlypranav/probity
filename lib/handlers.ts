/** Every request the screens can make. The server routes and the browser-only build both use these. */
import results from '@/data/test-results.json';
import { canApproveOnce, evaluate } from './engine';
import { hasGemini } from './gemini';
import { impact } from './impact';
import { instruct, validRule, type DraftRule } from './instruct';
import { getSample, loadDocs, reset, streamRun } from './pipeline';
import { formFromText, pdfText } from './read';
import { remote } from './remote';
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
  const allowed = kind === 'reject' ? c.decision.owner === 'Risk' : kind === 'approve_once' ? finance && canApproveOnce(c.findings) : ['ask_vendor', 'to_risk'].includes(kind) && finance;
  if (!allowed) return bad('That is not allowed for this vendor.', 409);
  const human: HumanAction = { kind, by: kind === 'reject' ? 'Risk' : 'Finance', at: new Date().toISOString() };
  const [others, rules] = await Promise.all([listCases(), listRules()]);
  const next = { ...c, human, ...evaluate({ id: c.id, form: c.form, docs: c.docs, others, rules }, human), updatedAt: human.at };
  await saveCase(next);
  return Response.json(next);
}

/** The vendor sends what was missing and the same case continues. Files already read are kept. */
export async function postResubmit(req: Request, id: string) {
  const c = await getCase(id);
  if (!c) return bad('That vendor does not exist.', 404);
  if (c.decision.owner !== 'Vendor') return bad('This vendor is not waiting for documents.', 409);
  let form = c.form, uploads;
  if (isJson(req)) {
    const s = getSample(c.sample);
    if (!s?.fix) return bad('There is no sample correction for this vendor.');
    uploads = await loadDocs(s.key, s.fix);
  } else {
    const fd = await req.formData(); let raw: unknown; try { raw = JSON.parse(String(fd.get('form'))); } catch { return bad('The form could not be read.'); }
    const f = formFrom({ ...c.form, ...(raw as object) }), u = await uploadsFrom(fd);
    if (typeof f === 'string') return bad(f);
    if (typeof u === 'string') return bad(u);
    form = f; uploads = u;
  }
  return streamRun({ id: c.id, sample: c.sample, form, uploads, keep: c.docs.filter((d) => !uploads.some((u) => u.slot === d.slot)), round: c.round + 1, createdAt: c.createdAt });
}

export async function getUpload(id: string, slot: string) {
  const f = await getFile(`${id}/${slot}`);
  return f ? new Response(Uint8Array.from(atob(f.b64), (x) => x.charCodeAt(0)), { headers: { 'content-type': f.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=60' } }) : new Response('Not found', { status: 404 });
}

export async function postPreview(req: Request) {
  const { text, limit, names } = await req.json();
  if (typeof text !== 'string' || !text.trim()) return bad('Write an instruction first.');
  const r = await instruct(text, { limit, names });
  if (r.kind !== 'rule') return Response.json(r);
  const [cases, rules] = await Promise.all([listCases(), listRules()]);
  return Response.json({ ...r, changes: impact(cases, rules, r.rule), checked: cases.length });
}

/** Finance approves a rule. It is saved, then applied to vendors that are still open. Past approvals stay. */
export async function postRule(req: Request) {
  const draft = (await req.json()).rule as DraftRule;
  if (!validRule(draft)) return bad('That rule would break a fixed limit.', 422);
  const [cases, rules] = await Promise.all([listCases(), listRules()]);
  const now = new Date().toISOString();
  const rule: Rule = { action: draft.action, when: draft.when, onlyIf: draft.onlyIf, text: draft.text.slice(0, 240), id: Math.max(3, ...rules.map((r) => r.id)) + 1, approvedBy: 'Finance', approvedAt: now, version: 1 };
  const changes = impact(cases, rules, draft);
  await saveRule(rule);
  for (const ch of changes) {
    const c = cases.find((x) => x.id === ch.id)!;
    if (c.decision.status === 'Approved' || c.decision.status === 'Rejected') continue;
    await saveCase({ ...c, ...evaluate({ id: c.id, form: c.form, docs: c.docs, others: cases, rules: [...rules, rule] }, c.human), settledByRule: rule.id, updatedAt: now });
  }
  return Response.json({ rule });
}

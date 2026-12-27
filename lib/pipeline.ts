import { decide, evaluate, runStage, STAGES } from './engine';
import { readDocument, toBase64 } from './read';
import { getSample, loadDocs, SAMPLES, type Upload } from './samples';
import { clearAll, deleteCase, listCases, listRules, saveCase, saveFile } from './store';
import type { DocReading, Finding, VendorCase, VendorForm } from './types';

export type RunEvent = { t: 'start'; id: string; form: VendorForm } | { t: 'working'; stage: string } | { t: 'stage'; stage: string; findings: Finding[]; docs?: DocReading[] } | { t: 'done'; case: VendorCase } | { t: 'error'; message: string };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PACE = Number(process.env.PACE_MS ?? 450); // each stage stays visible at least this long

export interface RunInput { id: string; form: VendorForm; uploads: Upload[]; keep?: DocReading[]; sample?: string; round?: number; createdAt?: string; hold?: VendorCase['hold']; updates?: VendorCase['updates'] }

/** Runs one vendor through every stage, telling the screen what happened as it happens. */
export async function* runVendor(i: RunInput): AsyncGenerator<RunEvent> {
  const now = () => new Date().toISOString(), createdAt = i.createdAt || now();
  yield { t: 'start', id: i.id, form: i.form };
  const findings: Finding[] = [];
  let docs: DocReading[] = [...(i.keep || []), ...i.uploads.map((u): DocReading => ({ slot: u.slot, fileName: u.fileName, fileUrl: u.url, kind: 'unknown', readable: false, reader: 'none', fields: {} }))];
  const base = () => ({ id: i.id, sample: i.sample, form: i.form, docs, round: i.round || 1, hold: i.hold, updates: i.updates, createdAt, updatedAt: now() });
  try {
    if (i.sample && !i.round) for (const c of await listCases()) if (c.sample === i.sample) await deleteCase(c.id);
    for (const u of i.uploads) if (!u.url) { await saveFile(`${i.id}/${u.slot}`, { mime: u.mime, b64: toBase64(u.bytes) }); docs = docs.map((d) => (d.slot === u.slot && !d.fileUrl ? { ...d, fileUrl: `/api/files/${i.id}/${u.slot}?v=${i.round || 1}` } : d)); }
    const [others, rules] = await Promise.all([listCases(), listRules()]);
    for (let n = 0; n < STAGES.length; n++) {
      const started = Date.now(), { stage } = STAGES[n];
      yield { t: 'working', stage };
      if (stage === 'Read') docs = [...(i.keep || []), ...(await Promise.all(i.uploads.map(async (u) => ({ ...(await readDocument(u.slot, u.fileName, u.mime, u.bytes)), fileUrl: docs.find((d) => d.slot === u.slot)?.fileUrl }))))];
      const out = runStage(n, { id: i.id, form: i.form, docs, others, rules, hold: i.hold });
      findings.push(...out);
      await wait(Math.max(0, PACE - (Date.now() - started)));
      yield { t: 'stage', stage, findings: out, docs: stage === 'Read' ? docs : undefined };
    }
    yield { t: 'working', stage: 'Decide' };
    await wait(PACE);
    const done: VendorCase = { ...base(), findings, decision: decide(findings, undefined, i.form) };
    await saveCase(done);
    yield { t: 'done', case: done };
  } catch (e) {
    // Fail closed: a fault stops the vendor for a person. It never approves.
    console.error(e);
    const f: Finding = { id: 'system-error', stage: 'Decide', severity: 'finance', title: 'A check could not be completed', detail: 'I stopped here. Nothing was approved.', why: 'Something went wrong while checking. Run the vendor again.' };
    const failed: VendorCase = { ...base(), findings: [...findings, f], decision: decide([f]) };
    try { await saveCase(failed); yield { t: 'done', case: failed }; } catch { yield { t: 'error', message: 'The vendor could not be saved. Nothing was approved.' }; }
  }
}

export function streamRun(i: RunInput): Response {
  const enc = new TextEncoder(), it = runVendor(i);
  return new Response(new ReadableStream({
    async pull(c) { const { value, done } = await it.next(); if (done) c.close(); else c.enqueue(enc.encode(JSON.stringify(value) + '\n')); },
  }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}

/** Starting state: four earlier vendors, read from their files without AI so a reset is quick and free. */
export async function reset() {
  await clearAll();
  let n = 0;
  for (const s of SAMPLES.filter((x) => !x.live)) {
    const docs = await Promise.all((await loadDocs(s.key, s.docs)).map(async (u) => ({ ...(await readDocument(u.slot, u.fileName, u.mime, u.bytes, true)), fileUrl: u.url })));
    const at = new Date(Date.now() - (6 - n++) * 3600e3).toISOString();
    const human = s.key === 'zenith' ? { kind: 'reject' as const, by: 'Risk' as const, at } : undefined;
    const { findings, decision } = evaluate({ id: s.key, form: s.form, docs, others: await listCases(), rules: [] }, human);
    await saveCase({ id: s.key, sample: s.key, form: s.form, docs, findings, decision, human, round: 1, createdAt: at, updatedAt: at });
  }
}
export { getSample, loadDocs };

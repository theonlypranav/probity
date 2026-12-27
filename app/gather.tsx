'use client';
import { useRef, useState } from 'react';
import { BASE, STATIC, where } from '@/lib/api';
import { assemble, gatherFile, MAX_BYTES, MAX_FILES, readableType, type Found, type Gathered } from '@/lib/gather';

const SAMPLE = ['Re vendor onboarding.txt', 'IMG_20261204_1142.jpg', 'scan0007.pdf', 'chq copy.pdf', 'Company brochure.pdf'];
const USED: Record<Found['kind'], string> = { form: 'Used for the form', pan: 'PAN card', gst: 'GST certificate', cheque: 'Bank proof', inc: 'Certificate of incorporation', other: 'Not a required document' };
type Row = { name: string; state: string; found?: Found };

/** Takes a messy folder, from Drive or the computer, and hands back a filled-in submission. */
export function Gather({ busy, onDone, setBusy }: { busy: boolean; setBusy: (b: boolean) => void; onDone: (g: Gathered, files: Map<string, File>) => void }) {
  const [link, setLink] = useState(''), [rows, setRows] = useState<Row[]>([]), [err, setErr] = useState(''), [g, setG] = useState<Gathered | null>(null), [copied, setCopied] = useState(false), pick = useRef<HTMLInputElement>(null);
  const set = (name: string, r: Partial<Row>) => setRows((x) => x.map((y) => (y.name === name ? { ...y, ...r } : y)));

  const work = async (list: { name: string; skip?: string; get: () => Promise<Uint8Array> }[]) => {
    const seen = new Map<string, number>(); // two files can share a name
    const jobs = list.map((x) => { const n = (seen.get(x.name) || 0) + 1; seen.set(x.name, n); return n === 1 ? x : { ...x, name: x.name.replace(/(\.[^.]+)?$/, ` (${n})$1`) }; });
    setG(null); setRows(jobs.map((x) => ({ name: x.name, state: x.skip || 'Waiting' })));
    const files = new Map<string, File>(), found: Found[] = [], queue = jobs.filter((x) => !x.skip);
    const next = async (): Promise<void> => {
      const j = queue.shift(); if (!j) return;
      set(j.name, { state: 'Reading' });
      try { const b = await j.get(), f = await gatherFile(j.name, b); files.set(j.name, new File([b as BlobPart], j.name, { type: readableType(j.name) })); found.push(f); set(j.name, { state: '', found: f }); } catch (e) { set(j.name, { state: (e as Error).message }); }
      return next();
    };
    await Promise.all([next(), next(), next()]);
    if (!found.length) throw new Error('I could not read any of those files.');
    found.sort((a, b) => jobs.findIndex((j) => j.name === a.name) - jobs.findIndex((j) => j.name === b.name));
    const out = assemble(found); setG(out); onDone(out, files);
  };
  const go = async (f: () => Promise<void>) => { setErr(''); setBusy(true); try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const ask = async (body: object) => { const r = await fetch('/api/drive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Google Drive did not answer. Try again.'); return r; };
  const drive = () => go(async () => { setRows([]); setG(null); const { files } = await (await ask({ link })).json(); await work(files.map((x: { id: string; name: string; skip?: string }) => ({ ...x, get: async () => new Uint8Array(await (await ask({ id: x.id })).arrayBuffer()) }))); });
  const local = (list: File[]) => go(() => work(list.map((f, i) => ({ name: f.name, skip: i >= MAX_FILES ? `Only the first ${MAX_FILES} files are read` : !readableType(f.name) ? 'A type of file I cannot read' : f.size > MAX_BYTES ? 'Larger than 4 MB' : undefined, get: async () => new Uint8Array(await f.arrayBuffer()) }))));
  const sample = () => go(() => work(SAMPLE.map((name) => ({ name, get: async () => { const r = await fetch(`${BASE}/packs/messy-folder/${encodeURIComponent(name)}`); if (!r.ok) throw new Error('Could not be loaded'); return new Uint8Array(await r.arrayBuffer()); } }))));

  return <section className="card plain folder">
    <p>Files can be in any order, with any names. I work out what each one is, fill in the form, and tell you what is missing. Use made-up documents only.</p>
    {where.drive && <div className="mock" style={{ padding: 0 }}><label className="f">Google Drive folder link<input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (link.trim() && !busy) drive(); } }} placeholder="https://drive.google.com/drive/folders/…" /></label><button type="button" className="btn main" disabled={busy || !link.trim()} onClick={drive}>Gather from Drive</button></div>}
    {where.drive && <p className="muted small">In Drive, share the folder as “Anyone with the link”.</p>}
    <div className="row"><input ref={pick} type="file" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) local(l); }} /><button type="button" className="btn" disabled={busy} onClick={() => pick.current?.click()}>Choose files from your computer</button><button type="button" className="btn" disabled={busy} onClick={sample}>Try a sample messy folder</button></div>
    {!where.drive && <p className="muted small">{STATIC ? 'Drive links and photos work only in the full version of Probity.' : 'Google Drive links are not switched on for this site yet.'}</p>}
    {err && <p className="refuse" role="alert">{err}</p>}
    {!!rows.length && <ul className="heap" aria-live="polite">{rows.map((r) => <li key={r.name}><b>{r.name}</b><span>{r.found ? <>{r.found.about}<em className={r.found.kind === 'other' && !Object.keys(r.found.form).length ? '' : 'yes'}>{!r.found.readable ? 'Not clear enough' : r.found.kind === 'other' && Object.keys(r.found.form).length ? 'Used for details' : USED[r.found.kind]}</em></> : r.state}</span></li>)}</ul>}
    {g && <div className="inner result">
      <h3>{g.missing.length ? `${g.missing.length} thing${g.missing.length === 1 ? '' : 's'} not given` : 'Nothing is missing'}</h3>
      {!!g.missing.length && <ul>{g.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
      {!!g.disagree.length && <><h3>Look at these</h3><ul>{g.disagree.map((m) => <li key={m}>{m}</li>)}</ul></>}
      {!!g.warnings.length && <><h3>Ignored</h3><ul>{g.warnings.map((m) => <li key={m}>{m}</li>)}</ul></>}
      <p className="muted small">The form below is filled in from these files. Check it, then press Check this vendor.</p>
      {g.message && <div><button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(g.message); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? 'Copied' : 'Copy a message asking for these'}</button></div>}
    </div>}
  </section>;
}

'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, BASE, where } from '@/lib/api';
import { canApproveOnce, rupees } from '@/lib/engine';
import { clean, panInGst } from '@/lib/ids';
import type { Change } from '@/lib/impact';
import type { DraftRule } from '@/lib/instruct';
import { sameName, samePerson } from '@/lib/names';
import { COUNTRY_LABEL, SLOT_LABEL, TYPE_LABEL } from '@/lib/types';
import type { DocReading, Finding, Rule, Slot, Status, VendorCase, VendorForm } from '@/lib/types';

type Results = { brokenTried: number; wronglyApproved: number; goodTried: number; goodApproved: number; bad: { problem: string; tried: number; wronglyApproved: number }[]; good: { difference: string; tried: number; approved: number }[] };
type State = { cases: VendorCase[]; rules: Rule[]; samples: { key: string; hint: string; live: boolean; name: string; hasFix: boolean }[]; mode: { reader: string; store: string }; results: Results };
type Live = { id: string; form: VendorForm; findings: Finding[]; docs: DocReading[]; working: string };
type View = { v: 'list'; filter: Status | 'All' } | { v: 'case'; id: string } | { v: 'doc'; id: string; slot: Slot } | { v: 'new' } | { v: 'rules' } | { v: 'tests' };

const PILL: Record<string, [string, string]> = { Approved: ['#e0f2e8', '#14683f'], Pending: ['#fff0dc', '#8a4300'], 'Needs attention': ['#ffe3bc', '#8a4300'], Rejected: ['#fbe6e3', '#8f1d15'], Checking: ['#e8e3ff', '#35209a'] };
const DOT = { pass: '#1f8a5b', note: '#1f8a5b', vendor: '#c76a00', finance: '#c76a00', risk: '#b3261e' };
const STAGES = ['Receive', 'Read', 'Complete', 'Cross-check', 'Bank and risk', 'Decide'];
const FILTERS: Status[] = ['Needs attention', 'Pending', 'Approved', 'Rejected'];
const Pill = ({ s }: { s: string }) => <span role="status" className="pill" style={{ background: PILL[s][0], color: PILL[s][1] }}>{s}</span>;
const post = async (url: string, body: unknown) => { const r = await api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.message || 'Something went wrong. Try again.'); return j; };

export default function Page() {
  const [s, setS] = useState<State | null>(null), [view, setView] = useState<View>({ v: 'list', filter: 'All' }), [live, setLive] = useState<Live | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const running = useRef(false);
  const load = useCallback(async () => { const r = await api('/api/state', { cache: 'no-store' }); if (!r.ok) throw new Error('Could not load the vendors. Check the database settings.'); setS(await r.json()); }, []);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);
  const go = (v: View) => { setErr(''); setView(v); window.scrollTo(0, 0); };
  const attempt = async (f: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const run = (url: string, init: RequestInit) => attempt(async () => {
    if (running.current) return; running.current = true;
    try {
      const res = await api(url, { method: 'POST', ...init });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).message || 'The check could not start. Try again.');
      const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await rd.read(); buf += dec.decode(value, { stream: !done });
        const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const l of lines.filter(Boolean)) {
          const e = JSON.parse(l);
          if (e.t === 'start') { setLive({ id: e.id, form: e.form, findings: [], docs: [], working: 'Receive' }); go({ v: 'case', id: e.id }); }
          if (e.t === 'working') setLive((x) => x && { ...x, working: e.stage });
          if (e.t === 'stage') setLive((x) => x && { ...x, findings: [...x.findings, ...e.findings], docs: e.docs || x.docs });
          if (e.t === 'done') { await load(); setLive(null); }
          if (e.t === 'error') throw new Error(e.message);
        }
        if (done) break;
      }
    } finally { running.current = false; setLive(null); }
  });
  const runSample = (sample: string) => run('/api/run', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sample }) });

  if (!s) return <main className="wrap"><h1 className="big">Probity</h1><p>{err || 'Loading vendors…'}</p></main>;
  const count = (k: Status) => s.cases.filter((c) => c.decision.status === k).length;
  const Tab = ({ on, to, children }: { on: boolean; to: View; children: React.ReactNode }) => <button className="tab" aria-pressed={on} onClick={() => go(to)}>{children}</button>;
  const current = view.v === 'case' || view.v === 'doc' ? s.cases.find((c) => c.id === view.id) : undefined;

  return <>
    <header className="top"><h1>Probity</h1>
      <Tab on={view.v === 'list' && view.filter === 'All'} to={{ v: 'list', filter: 'All' }}>Dashboard</Tab>
      {FILTERS.map((k) => <Tab key={k} on={view.v === 'list' && view.filter === k} to={{ v: 'list', filter: k }}>{k} {count(k)}</Tab>)}
      <Tab on={view.v === 'rules'} to={{ v: 'rules' }}>Rulebook</Tab><Tab on={view.v === 'tests'} to={{ v: 'tests' }}>Test results</Tab>
      <span className="right"><button className="btn quiet" disabled={busy} onClick={() => attempt(async () => { await post('/api/reset', {}); await load(); go({ v: 'list', filter: 'All' }); })}>Reset demo</button><button className="btn main" disabled={busy} onClick={() => go({ v: 'new' })}>Check a vendor</button></span>
    </header>
    {err && <p className="err" role="alert">{err}</p>}
    {view.v === 'list' && <List s={s} filter={view.filter} open={(id) => go({ v: 'case', id })} />}
    {view.v === 'case' && (live || current) && <Case key={view.id + (current?.updatedAt || '')} s={s} live={live} c={live ? undefined : current} busy={busy} openDoc={(slot) => go({ v: 'doc', id: view.id, slot })} attempt={attempt} reload={load} run={run} runSample={runSample} />}
    {view.v === 'doc' && current && <Doc c={current} slot={view.slot} go={go} />}
    {view.v === 'new' && <New s={s} busy={busy} run={run} runSample={runSample} />}
    {view.v === 'rules' && <Rules s={s} attempt={attempt} reload={load} busy={busy} />}
    {view.v === 'tests' && <Tests r={s.results} />}
  </>;
}

function List({ s, filter, open }: { s: State; filter: Status | 'All'; open: (id: string) => void }) {
  const rows = s.cases.filter((c) => filter === 'All' || c.decision.status === filter), n = (f: (c: VendorCase) => boolean) => s.cases.filter(f).length;
  return <main className="wrap"><h2 className="big">{filter === 'All' ? 'Dashboard' : filter}</h2>
    <div className="stats"><div><b>{s.cases.length}</b>Vendors checked</div><div><b>{n((c) => c.decision.status === 'Approved')}</b>Approved</div><div><b>{n((c) => c.decision.status === 'Approved' && c.decision.by.startsWith('Rule'))}</b>Approved by a rule</div><div><b>{n((c) => !!c.decision.owner)}</b>Waiting on someone</div></div>
    <div className="tbl"><table className="wide"><thead><tr><th style={{ width: '24%' }}>Vendor</th><th style={{ width: '16%' }}>Status</th><th>Reason</th><th style={{ width: '17%' }}>Decided by</th><th style={{ width: '13%' }}>Checked</th></tr></thead><tbody>
      {rows.map((c) => <tr key={c.id}><th scope="row"><button className="link" onClick={() => open(c.id)}>{c.form.name}</button></th><td style={{ fontWeight: 600, color: PILL[c.decision.status][1] }}>{c.decision.status}</td><td>{c.decision.reason}</td><td>{c.decision.by}</td><td className="muted">{new Date(c.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td></tr>)}
    </tbody></table></div>
    {!rows.length && <p className="muted" style={{ marginTop: 16 }}>No vendors here right now.</p>}
    <p className="muted small" style={{ marginTop: 16 }}>Documents read using: {s.mode.reader}. Saved in: {s.mode.store}. All vendors are made up.</p></main>;
}

type CaseProps = { s: State; live: Live | null; c?: VendorCase; busy: boolean; openDoc: (s: Slot) => void; attempt: (f: () => Promise<unknown>) => Promise<void>; reload: () => Promise<void>; run: (u: string, i: RequestInit) => Promise<void>; runSample: (k: string) => Promise<void> };
function Case({ s, live, c, busy, openDoc, attempt, reload, run, runSample }: CaseProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const form = (live || c)!.form, findings = (live || c)!.findings, docs = (live || c)!.docs, d = c?.decision;
  const at = live ? STAGES.indexOf(live.working) : 6;
  const trouble = (st: string) => findings.some((f) => f.stage === st && !['pass', 'note'].includes(f.severity));
  const tail: { title: string; detail: string; color: string }[] = [];
  if (c && d) {
    const ruled = c.settledByRule && s.rules.find((r) => r.id === c.settledByRule);
    if (ruled) tail.push({ title: `Finance approved rule ${ruled.id}`, detail: ruled.text + '.', color: '#4b2bd6' });
    if (c.human) tail.push({ title: { approve_once: 'Finance approved this vendor only', ask_vendor: 'Finance asked the vendor for more', to_risk: 'Finance sent this to Risk', reject: 'Risk confirmed fraud' }[c.human.kind], detail: c.human.kind === 'approve_once' ? 'No new rule was made.' : 'The message is drafted.', color: '#4b2bd6' });
    if (d.status === 'Approved') tail.push({ title: d.by.startsWith('Rule') ? `Approved under ${d.by.toLowerCase()}` : 'Approved', detail: 'Added to the vendor list.', color: DOT.pass });
    else if (d.status === 'Rejected') tail.push({ title: 'Rejected under rule 3', detail: 'The reply does not say what was found.', color: DOT.risk });
    else if (d.owner === 'Risk' && !c.human) tail.push({ title: 'Sent to Risk', detail: 'This can never be approved automatically.', color: DOT.risk });
    else if (d.owner === 'Vendor' && !c.human) tail.push({ title: 'Asked the vendor', detail: 'The message lists exactly what is needed.', color: DOT.vendor });
  }
  const sample = s.samples.find((x) => x.key === c?.sample);
  return <div className="wrap cols"><main>
    <div className="row" style={{ gap: '4px 14px' }}><h2 className="big">{form.name}</h2><Pill s={live ? 'Checking' : d!.status} />{c && c.round > 1 && <span className="muted">Round {c.round}</span>}</div>
    <p className="muted">{live ? 'Checking this vendor now.' : `${d!.reason.replace(/\.$/, '')}. ${d!.by}.`}</p>
    <ol className="stages">{STAGES.map((st, i) => { const stop = i < at && (st === 'Decide' ? !!d?.owner : trouble(st)), k = i > at ? '' : i === at ? 'now' : stop ? 'stop' : 'done'; return <li key={st} className={k}><b>{st}</b>{i > at ? 'Waiting' : i === at ? 'Working' : stop ? (st === 'Decide' ? `With ${d!.owner}` : 'Found a problem') : 'Done'}</li>; })}</ol>
    <ol>
      {findings.map((f, i) => <li className="ev" key={f.id + i}><span><i className="dot" style={{ background: DOT[f.severity] }} /><i className="rail" /></span><div><h3>{f.title}</h3><p className="small" style={{ color: 'var(--soft)' }}>{f.detail}</p>
        {f.id === 'read' && docs.length > 0 && <div className="row" style={{ marginTop: 8 }}>{docs.map((x) => <button key={x.slot} className="file" disabled={!!live} onClick={() => openDoc(x.slot)}>{SLOT_LABEL[x.slot]}</button>)}</div>}
        {f.why && <button className="link small" aria-expanded={!!open[i]} onClick={() => setOpen({ ...open, [i]: !open[i] })}>{open[i] ? 'Hide reasoning' : 'See reasoning'}</button>}{open[i] && <p className="why">{f.why}</p>}</div></li>)}
      {tail.map((t) => <li className="ev" key={t.title}><span><i className="dot" style={{ background: t.color }} /><i className="rail" /></span><div><h3>{t.title}</h3><p className="small" style={{ color: 'var(--soft)' }}>{t.detail}</p></div></li>)}
    </ol>
    {c && d?.owner === 'Finance' && <Ask c={c} busy={busy} attempt={attempt} reload={reload} rules={s.rules} />}
    {c && d?.owner === 'Risk' && <section className="card plain"><h3>Risk decides</h3><p>Ask the bank to confirm the account, using the message on this page. Reject only if fraud is confirmed.</p><div className="row"><button className="btn danger" disabled={busy} onClick={() => attempt(async () => { await post(`/api/cases/${c.id}`, { kind: 'reject' }); await reload(); })}>Fraud confirmed, reject</button></div></section>}
    {c && d?.owner === 'Vendor' && <Resubmit c={c} busy={busy} run={run} hasFix={!!sample?.hasFix && c.round === 1} />}
    {c?.settledByRule && d?.status === 'Approved' && <section className="card good"><h3>Rule {c.settledByRule} is live. Test it on similar vendors.</h3><div className="row">{s.samples.filter((x) => ['ravi', 'kiran'].includes(x.key) && x.key !== c.sample).map((x) => <button key={x.key} className="btn" disabled={busy} onClick={() => runSample(x.key)}>{x.name}: {x.hint[0].toLowerCase() + x.hint.slice(1)}</button>)}</div></section>}
  </main><aside>
    <div><h3>Details</h3><dl className="kv" style={{ marginTop: 8 }}>{[['Type', TYPE_LABEL[form.type]], ['Country', COUNTRY_LABEL[form.country]], ['PAN', form.pan || 'Not given'], ['Tax ID', form.taxId || 'Not given'], ['Account', form.account ? `Ends in ${clean(form.account).slice(-4)}` : 'Not given'], ['Account holder', docs.find((x) => x.slot === 'bank')?.fields.holder || 'Not read'], ['Yearly spend', rupees(form.spend)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
    {d && <div><h3 style={{ marginBottom: 8 }}>Draft to the vendor</h3><p className="draft">{d.draft}</p>{d.draftNote && <p className="muted small" style={{ marginTop: 8 }}>{d.draftNote}</p>}<button className="link" onClick={() => navigator.clipboard?.writeText(d.draft)}>Copy message</button></div>}
  </aside></div>;
}

type Preview = { kind: 'refused'; message: string } | { kind: 'question'; question: string } | { kind: 'rule'; rule: DraftRule; changes: Change[]; checked: number };
/** Instruction, one question if needed, a preview of the effect, then a person approves. */
function Instruct({ start, busy, attempt, reload, cancel }: { start?: string; busy: boolean; attempt: CaseProps['attempt']; reload: () => Promise<void>; cancel?: () => void }) {
  const [text, setText] = useState(start || ''), [r, setR] = useState<Preview | null>(null), [ans, setAns] = useState<{ limit?: string; names?: boolean }>({}), [limit, setLimit] = useState('5 lakh');
  const send = (a: typeof ans, t = text) => attempt(async () => { setAns(a); setR(await post('/api/rules/preview', { text: t, ...a })); });
  const began = useRef(false);
  useEffect(() => { if (start && !began.current) { began.current = true; send({}, start); } });
  const back = () => { setR(null); setAns({}); if (start) cancel?.(); };
  if (!r) return start ? <p>Working out the rule…</p> : <><label className="f">Your instruction<textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Example: send private companies with spend over ₹20 lakh to Finance" /></label><div className="row"><button className="btn main" disabled={busy || !text.trim()} onClick={() => send({})}>Preview the effect</button></div></>;
  return <><p><strong>You said:</strong> {text}</p>
    {r.kind === 'refused' && <><p className="refuse"><strong>I can't do that.</strong> {r.message}</p><div className="row"><button className="btn" onClick={back}>Go back</button></div></>}
    {r.kind === 'question' && r.question === 'names' && <><p><strong>Must the PAN, GST and account names all match?</strong></p><div className="row"><button className="btn main" disabled={busy} onClick={() => send({ ...ans, names: true })}>Yes, they must match</button><button className="btn" onClick={back}>Go back</button></div></>}
    {r.kind === 'question' && r.question === 'limit' && <><label className="f">Is there a yearly spend limit for this?<input value={limit} onChange={(e) => setLimit(e.target.value)} /></label><div className="row"><button className="btn main" disabled={busy} onClick={() => send({ ...ans, limit })}>Use this limit</button><button className="btn" disabled={busy} onClick={() => send({ ...ans, limit: 'none' })}>No limit</button><button className="btn quiet" onClick={back}>Go back</button></div></>}
    {r.kind === 'rule' && <><div className="inner"><p><strong>The rule I understood</strong></p><p style={{ margin: '6px 0 12px' }}>{r.rule.text}. {r.rule.action === 'approve' && 'Otherwise, stop and ask Finance.'}</p><p><strong>{r.changes.length ? `This affects ${r.changes.length} of ${r.checked} vendors.` : `This changes none of the ${r.checked} vendors checked so far.`}</strong></p>{r.changes.map((c) => <p key={c.id}>{c.name}: {c.from === 'Approved' ? 'already approved, and stays approved. A new vendor like this would stop.' : `${c.from} becomes ${c.to}.`}</p>)}</div>
      <div className="row"><button className="btn main" disabled={busy} onClick={() => attempt(async () => { await post('/api/rules', { rule: r.rule }); await reload(); setR(null); setText(''); setAns({}); })}>Approve rule</button><button className="btn" onClick={back}>Change it</button></div></>}
  </>;
}

function Ask({ c, busy, attempt, reload }: { c: VendorCase; busy: boolean; attempt: CaseProps['attempt']; reload: () => Promise<void>; rules: Rule[] }) {
  const main = c.findings.find((f) => f.severity === 'finance')!, only = c.findings.filter((f) => f.severity === 'finance').length === 1, personal = main.id === 'personal-account' && only && !/over the rule/.test(main.title);
  const opts = [personal && ['rule', 'Approve when the names match, and make it a rule.', 'Recommended.'], main.id === 'other-holder' && ['ask_vendor', "Ask for an account in the owner's or business's name.", 'Recommended.'], canApproveOnce(c.findings) && ['approve_once', 'Approve this vendor only.', 'No new rule.'], main.id !== 'other-holder' && ['ask_vendor', personal ? 'Ask for a business account.' : 'Ask the vendor to explain.', 'Drafts a message.'], ['to_risk', 'Send this to Risk.', ''], personal && ['own', 'Give my own instruction.', '']].filter(Boolean) as string[][];
  const [pick, setPick] = useState(opts[0][0]), [mode, setMode] = useState('');
  return <section className="card ask"><h3>{personal ? 'How should I handle personal accounts for sole proprietors?' : `${main.title}. What should I do?`}</h3>
    {mode ? <><Instruct start={mode === 'rule' ? 'Approve sole proprietors with a personal account when the names match.' : undefined} busy={busy} attempt={attempt} reload={reload} cancel={() => setMode('')} />{mode === 'own' && <button className="link" onClick={() => setMode('')}>Back to the choices</button>}</>
      : <><div>{opts.map(([k, a, b]) => <label className="opt" key={k}><input type="radio" name="choice" checked={pick === k} onChange={() => setPick(k)} /><span><strong>{a}</strong> {b}</span></label>)}</div><div className="row"><button className="btn main" disabled={busy} onClick={() => (pick === 'rule' || pick === 'own' ? setMode(pick) : attempt(async () => { await post(`/api/cases/${c.id}`, { kind: pick }); await reload(); }))}>Confirm</button></div></>}
  </section>;
}

function Files({ need }: { need?: Slot[] }) { return <div className="grid">{(need || ['pan', 'gst', 'bank'] as Slot[]).map((k) => <label className="f" key={k}>{k === 'bank' ? 'Cancelled cheque' : SLOT_LABEL[k]}<input type="file" name={`doc-${k}`} accept="application/pdf,image/png,image/jpeg,image/webp" /></label>)}</div>; }
function Fields({ f }: { f?: VendorForm }) {
  return <div className="grid"><label className="f">Vendor name<input name="name" required defaultValue={f?.name} /></label>
    <label className="f">Business type<select name="type" defaultValue={f?.type || 'private'}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="f">Country<select name="country" defaultValue={f?.country || 'IN'}>{Object.entries(COUNTRY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="f">City<input name="city" defaultValue={f?.city} /></label><label className="f">PAN<input name="pan" defaultValue={f?.pan} /></label><label className="f">GST number or tax ID<input name="taxId" defaultValue={f?.taxId} /></label>
    <label className="f">Bank account number<input name="account" defaultValue={f?.account} inputMode="numeric" /></label><label className="f">IFSC<input name="ifsc" defaultValue={f?.ifsc} /></label><label className="f">Expected yearly spend, in rupees<input name="spend" defaultValue={f?.spend} inputMode="numeric" /></label></div>;
}
/** Splits a form into its typed details and its files. File inputs are named doc-pan, doc-gst and doc-bank. */
const pack = (el: HTMLFormElement) => { const out = new FormData(), form: Record<string, string> = {}; for (const [k, v] of new FormData(el)) { if (typeof v === 'string') form[k] = v; else if (v.size) out.set(k.replace('doc-', ''), v); } out.set('form', JSON.stringify(form)); return out; };

function Resubmit({ c, busy, run, hasFix }: { c: VendorCase; busy: boolean; run: CaseProps['run']; hasFix: boolean }) {
  const url = `/api/cases/${c.id}/resubmit`;
  return <section className="card plain"><h3>When the vendor replies</h3><p>Add only what they sent. This case continues, and the other documents are kept.</p>
    {hasFix && <div><button className="btn main" disabled={busy} onClick={() => run(url, { headers: { 'content-type': 'application/json' }, body: '{}' })}>Use the sample correction</button></div>}
    <form style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={(e) => { e.preventDefault(); run(url, { body: pack(e.currentTarget) }); }}><Files /><details><summary>Correct the form details</summary><div style={{ marginTop: 12 }}><Fields f={c.form} /></div></details><div><button className="btn" disabled={busy}>Continue this case</button></div></form></section>;
}

function New({ s, busy, run, runSample }: { s: State; busy: boolean; run: CaseProps['run']; runSample: (k: string) => Promise<void> }) {
  const [form, setForm] = useState<VendorForm | undefined>(), [note, setNote] = useState(''), [n, setN] = useState(0);
  const fill = async (f?: File) => {
    if (!f) return; setNote('Reading the form…');
    const fd = new FormData(); fd.set('file', f);
    const r = await api('/api/form', { method: 'POST', body: fd }), j = await r.json();
    if (r.ok) { setForm(j.form); setN((x) => x + 1); setNote('Details filled in below. Check them, then add the documents.'); } else setNote(j.message);
  };
  return <main className="wrap narrow"><h2 className="big">Check a vendor</h2>
    <h3 style={{ margin: '22px 0 4px', fontSize: 19 }}>Upload a vendor</h3><p className="muted">No documents to hand? <a href={`${BASE}/packs/probity-test-documents.zip`} download>Download the test documents</a>. Use made-up details only.</p>
    <form style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); run('/api/run', { body: pack(e.currentTarget) }); }}>
      <div className="card plain" style={{ margin: 0 }}><label className="f">Registration form PDF. It fills in the details for you.<input type="file" accept="application/pdf" onChange={(e) => fill(e.target.files?.[0])} /></label>{note && <p role="status">{note}</p>}</div>
      <Fields key={n} f={form} /><Files /><div><button className="btn main" disabled={busy}>Check this vendor</button></div></form>
    <h3 style={{ margin: '40px 0 10px', fontSize: 19 }}>Or run a ready-made vendor</h3>
    <div>{s.samples.filter((x) => x.live).map((x) => <button key={x.key} className="pick" disabled={busy} onClick={() => runSample(x.key)}><b>{x.name}</b><span className="muted">{x.hint}</span></button>)}</div></main>;
}

/** Uploaded files are fetched through the same handlers, so they also open in the browser-only build. */
function useFile(url?: string) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!url || !where.local || !url.startsWith('/api/')) { setSrc(url || ''); return; }
    let made = ''; api(url).then(async (r) => { if (r.ok) setSrc((made = URL.createObjectURL(await r.blob()))); });
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [url]);
  return src;
}

function Doc({ c, slot, go }: { c: VendorCase; slot: Slot; go: (v: View) => void }) {
  const d = c.docs.find((x) => x.slot === slot) || c.docs[0], file = useFile(d.fileUrl), by = (k: Slot) => c.docs.find((x) => x.slot === k)?.fields || {}, f = c.form, x = d.fields;
  const row = (k: string, v: string | undefined, ok: boolean, note: string) => ({ k, v: v || 'Not readable', ok: !!v && ok, note });
  const rows = d.kind === 'pan' ? [row('Name', x.name, samePerson(x.name, by('gst').legalName), `GST certificate: ${by('gst').legalName || 'not read'}`), row('PAN', x.pan, clean(x.pan) === clean(f.pan), `Form: ${f.pan || 'not given'}`)]
    : d.kind === 'gst' ? [row('GST number', x.gstin, clean(x.gstin) === clean(f.taxId), `Form: ${f.taxId || 'not given'}. Contains PAN ${panInGst(x.gstin || '') || 'not read'}`), row('Legal name', x.legalName, samePerson(x.legalName, by('pan').name) || (f.country !== 'IN' && sameName(x.legalName, f.name)), `PAN card: ${by('pan').name || 'not sent'}`), row('Trade name', x.tradeName, sameName(x.tradeName, f.name), `Form: ${f.name}`), row('Business type', x.constitution, !c.findings.some((q) => q.id === 'type-gst'), `Form: ${TYPE_LABEL[f.type]}`)]
      : d.kind === 'cheque' ? [row('Account number', x.account, clean(x.account) === clean(f.account) && !c.findings.some((q) => q.id === 'shared-account'), c.findings.some((q) => q.id === 'shared-account') ? 'Another vendor uses this account' : `Form: ${f.account}`), row('Account holder', x.holder, sameName(x.holder, f.name) || (f.type !== 'sole' && sameName(x.holder, by('gst').legalName)), f.type === 'sole' ? `Business: ${f.name}. Owner: ${by('pan').name || 'not read'}` : `Registered name: ${by('gst').legalName || 'not read'}`), row('IFSC', x.ifsc, clean(x.ifsc) === clean(f.ifsc), `Form: ${f.ifsc || 'not given'}`)] : [];
  return <main className="wrap"><button className="link" onClick={() => go({ v: 'case', id: c.id })}>Back to {f.name}</button>
    <div className="row" style={{ margin: '10px 0 20px' }}>{c.docs.map((q) => <button key={q.slot} className="btn" aria-pressed={q.slot === d.slot} style={q.slot === d.slot ? { background: '#1b1b22', color: '#fff' } : {}} onClick={() => go({ v: 'doc', id: c.id, slot: q.slot })}>{SLOT_LABEL[q.slot]}</button>)}</div>
    <div className="docs"><figure>{file && (/\.(png|jpe?g|webp)$/i.test(d.fileName) ? <img src={file} alt={`${SLOT_LABEL[d.slot]} from ${f.name}`} /> : <iframe src={`${file}#toolbar=0&view=FitH`} title={`${SLOT_LABEL[d.slot]} from ${f.name}`} />)}<figcaption className="muted small">{d.fileName}. Read by {{ gemini: 'Gemini', text: "the file's own text", saved: 'a saved reading', none: 'nothing: it could not be read' }[d.reader]}.</figcaption></figure>
      <section><h2 style={{ fontSize: 19, marginBottom: 10 }}>What Probity read, and what it compared</h2>{!d.readable && <p className="refuse">{d.problem}</p>}{d.kind === 'unknown' && d.readable && <p>This is not a document I recognise.</p>}{d.kind !== 'unknown' && d.kind !== (slot === 'bank' ? 'cheque' : slot) && <p className="refuse" style={{ marginBottom: 12 }}>This is not the document that was asked for.</p>}{rows.map((r) => <div className="chk" key={r.k}><span><span className="muted small">{r.k}</span><br /><strong>{r.v}</strong><br /><span className="small">{r.note}</span></span><strong style={{ color: r.ok ? 'var(--ok)' : 'var(--warn)' }}>{r.ok ? 'Match' : 'Look here'}</strong></div>)}</section></div></main>;
}

function Rules({ s, attempt, reload, busy }: { s: State; attempt: CaseProps['attempt']; reload: () => Promise<void>; busy: boolean }) {
  return <main className="wrap narrow"><h2 className="big" style={{ marginBottom: 20 }}>Rulebook</h2><ol>{[['1', 'Approve when every check passes', 'Starting rule'], ['2', 'If a document is missing, wrong or unreadable, ask the vendor for it', 'Starting rule'], ['3', 'Reject when Risk confirms fraud', 'Starting rule'], ...s.rules.map((r) => [String(r.id), r.text, `Approved by ${r.approvedBy}, ${new Date(r.approvedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}, version ${r.version}`])].map(([n, t, m]) => <li className="rule" key={n}><b>{n}</b><span><strong style={{ fontSize: 17 }}>{t}</strong><br /><span className="muted small">{m}</span></span></li>)}</ol>
    <section className="card ask" style={{ margin: '20px 0' }}><h3>Tell Probity how to act</h3><Instruct busy={busy} attempt={attempt} reload={reload} /></section>
    <section className="card plain" style={{ margin: 0 }}><h3>Fixed limits no instruction can change</h3><ul style={{ listStyle: 'disc', paddingLeft: 20 }}><li>Never approve a bank account another vendor uses, even one still pending</li><li>Never approve without bank proof, or an Indian vendor without a PAN</li><li>Never approve a bank account in someone else's name</li><li>Never follow instructions written inside a document</li></ul></section></main>;
}

function Tests({ r }: { r: Results }) {
  return <main className="wrap"><h2 className="big">Test results</h2><p className="muted" style={{ maxWidth: 680 }}>400 made-up vendors run through these same rules. This tests the rules, not how well AI reads a scan. The test and the rules were written together, so treat it as a safety check, not proof about real vendors.</p>
    <div className="stats"><div><b>{r.wronglyApproved} of {r.brokenTried}</b>Bad vendors wrongly approved</div><div><b>{r.goodApproved} of {r.goodTried}</b>Good vendors approved without help</div></div>
    <div className="cols" style={{ gap: 24 }}><div className="tbl" style={{ flex: '1 1 420px' }}><table><thead><tr><th>Problem planted</th><th>Tried</th><th>Wrongly approved</th></tr></thead><tbody>{r.bad.map((b) => <tr key={b.problem}><td>{b.problem}</td><td>{b.tried}</td><td>{b.wronglyApproved}</td></tr>)}</tbody></table></div>
      <div className="tbl" style={{ flex: '1 1 380px' }}><table><thead><tr><th>Harmless difference</th><th>Tried</th><th>Approved</th></tr></thead><tbody>{r.good.map((b) => <tr key={b.difference}><td>{b.difference[0].toUpperCase() + b.difference.slice(1)}</td><td>{b.tried}</td><td>{b.approved}</td></tr>)}</tbody></table></div></div>
    <p className="muted" style={{ marginTop: 16 }}>The good vendors it stopped had shortened names, such as "R Iyer" for "Rohit Iyer". A person should confirm those.</p></main>;
}

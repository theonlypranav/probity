'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, BASE, where } from '@/lib/api';
import { canApproveOnce, canClear, rupees } from '@/lib/engine';
import { clean, panInGst, validCin } from '@/lib/ids';
import { MOCKS, mockFile } from '@/lib/mock';
import type { Gathered } from '@/lib/gather';
import type { Change } from '@/lib/impact';
import { RECOMMENDED, type DraftRule } from '@/lib/instruct';
import { smooth } from '@/lib/smooth';
import { toCsv } from '@/lib/csv';
import { Flow } from './flow';
import { Gather } from './gather';
import { Home } from './home';
import { PickRulebook, RulebookFile } from './rulebook';
import { Tour } from './tour';
import { VendorPage, vendorLink } from './vendor';
import { asksFor } from '@/lib/asks';
import { sameName, samePerson } from '@/lib/names';
import { COUNTRY_LABEL, SLOT_LABEL, SLOTS, TYPE_LABEL } from '@/lib/types';
import type { DocReading, Finding, Rule, Slot, Status, VendorCase, VendorForm } from '@/lib/types';

type Results = { brokenTried: number; wronglyApproved: number; goodTried: number; goodApproved: number; bad: { problem: string; tried: number; wronglyApproved: number }[]; good: { difference: string; tried: number; approved: number }[] };
type State = { cases: VendorCase[]; rules: Rule[]; samples: { key: string; hint: string; live: boolean; name: string; hasFix: boolean }[]; mode: { reader: string; store: string }; results: Results };
type Live = { id: string; form: VendorForm; findings: Finding[]; docs: DocReading[]; working: string };
type View = { v: 'home' } | { v: 'how' } | { v: 'list'; filter: Status | 'All' } | { v: 'case'; id: string } | { v: 'doc'; id: string; slot: Slot } | { v: 'vendor'; id: string } | { v: 'new'; mock?: string; at?: number } | { v: 'rules' } | { v: 'tests' };

const PILL: Record<string, [string, string]> = { Approved: ['#e0f2e8', '#14683f'], Pending: ['#fff0dc', '#8a4300'], 'Needs attention': ['#ffe3bc', '#8a4300'], Rejected: ['#fbe6e3', '#8f1d15'], Checking: ['#e8e3ff', '#35209a'] };
const TILE: Record<Status, string> = { 'Needs attention': '#e08a00', Pending: '#8a8a96', Approved: '#1f8a5b', Rejected: '#b3261e' };
const DOT = { pass: '#1f8a5b', note: '#1f8a5b', vendor: '#c76a00', finance: '#c76a00', risk: '#b3261e' };
const STAGES = ['Receive', 'Read', 'Complete', 'Cross-check', 'Bank and risk', 'Decide'];
const FILTERS: Status[] = ['Needs attention', 'Pending', 'Approved', 'Rejected'];
const Pill = ({ s }: { s: string }) => <span role="status" className="pill" style={{ background: PILL[s][0], color: PILL[s][1] }}>{s}</span>;
const post = async (url: string, body: unknown) => { const r = await api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.message || 'Something went wrong. Try again.'); return j; };

/** Lets the vendor's name travel between its row and its page. Only one element may hold the name. */
const nameRow = (id: string) => document.querySelectorAll<HTMLElement>('[data-row]').forEach((e) => { e.style.viewTransitionName = e.dataset.row === id ? 'vendor' : ''; });

const HASH: Record<View['v'], string> = { home: '', how: '#how-it-works', list: '#dashboard', case: '#dashboard', doc: '#dashboard', vendor: '#vendor/', new: '#check', rules: '#rulebook', tests: '#test-results' };

export default function Page() {
  const [s, setS] = useState<State | null>(null), [view, setView] = useState<View>({ v: 'home' }), [live, setLive] = useState<Live | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [tour, setTour] = useState(false);
  const running = useRef(false);
  const shown = useRef(false);
  const load = useCallback(async (also?: () => void) => { const r = await api('/api/state', { cache: 'no-store' }); if (!r.ok) throw new Error('Could not load the vendors. Check the database settings.'); const next = await r.json(), first = !shown.current; shown.current = true; const put = () => { setS(next); also?.(); }; if (first) put(); else await smooth(put, 'soft'); }, []);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);
  const go = (v: View) => { setErr(''); const away = view.v !== v.v; nameRow(v.v === 'case' ? v.id : ''); smooth(() => setView(v), away ? 'screen' : 'soft', () => { window.scrollTo(0, 0); nameRow(view.v === 'case' ? view.id : ''); }); const to = location.pathname + HASH[v.v] + (v.v === 'vendor' ? v.id : ''); if (to !== location.pathname + location.hash) history.pushState(null, '', to); };
  // The front page is the plain address. Each other page has its own, so refresh and the back button work.
  useLayoutEffect(() => {
    const at = (): View => { const own = location.hash.match(/^#vendor\/([\w-]+)$/); if (own) return { v: 'vendor', id: own[1] }; const v = Object.entries(HASH).find(([, h]) => h && h === location.hash)?.[0]; return v === 'how' || v === 'rules' || v === 'tests' || v === 'new' ? { v } : v ? { v: 'list', filter: 'All' } : { v: 'home' }; };
    setView(at()); if (location.hash === '#home') history.replaceState(null, '', location.pathname); delete document.documentElement.dataset.deep;
    const back = () => { smooth(() => setView(at()), 'screen', () => window.scrollTo(0, 0)); };
    window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back);
  }, []);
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
          if (e.t === 'done') await load(() => setLive(null));
          if (e.t === 'error') throw new Error(e.message);
        }
        if (done) break;
      }
    } finally { running.current = false; setLive(null); }
  });
  const runSample = (sample: string) => run('/api/run', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sample }) });

  const reset = async () => { await post('/api/reset', {}); await load(); go({ v: 'list', filter: 'All' }); };

  const front = view.v === 'home' || view.v === 'how';
  if (!s && !front) return <main className="wrap"><h1 className="big">Probity</h1><p>{err || 'Loading vendors…'}</p></main>;
  if (s && view.v === 'vendor') { const c = s.cases.find((x) => x.id === view.id); return <VendorPage c={c} reload={load} back={() => go(c ? { v: 'case', id: c.id } : { v: 'list', filter: 'All' })} />; }
  const Tab = ({ on, to, children }: { on: boolean; to: View; children: React.ReactNode }) => <button className="tab" aria-pressed={on} onClick={() => go(to)}>{children}</button>;
  const current = view.v === 'case' || view.v === 'doc' ? s?.cases.find((c) => c.id === view.id) : undefined;

  return <>
    <header className={view.v === 'home' ? 'top onhero' : 'top'}><h1><button className="logo" aria-label="Probity home" onClick={() => go({ v: 'home' })}>Probity</button></h1>
      <nav><Tab on={view.v === 'how'} to={{ v: 'how' }}>How it works</Tab><Tab on={view.v === 'list' || view.v === 'case' || view.v === 'doc'} to={{ v: 'list', filter: 'All' }}>Dashboard</Tab><Tab on={view.v === 'rules'} to={{ v: 'rules' }}>Rulebook</Tab><Tab on={view.v === 'tests'} to={{ v: 'tests' }}>Test results</Tab></nav>
      <span className="right">{view.v === 'home' ? <button className="btn go" onClick={() => go({ v: 'list', filter: 'All' })}>Open the app</button> : <><button className="btn quiet" disabled={busy || tour} onClick={() => attempt(reset)}>Reset demo</button><button className="btn" disabled={busy || tour} onClick={() => setTour(true)}><i className="play" aria-hidden="true" />Walk me through</button><button className="btn main" disabled={busy} onClick={() => go({ v: 'new' })}>Check a vendor</button></>}</span>
    </header>
    {err && <p className="err" role="alert">{err}</p>}
    {view.v === 'home' && <Home how={() => go({ v: 'how' })} open={() => go({ v: 'list', filter: 'All' })} tour={() => { go({ v: 'list', filter: 'All' }); setTour(true); }} />}
    {view.v === 'how' && <Flow tryIt={(mock) => go({ v: 'new', mock, at: Date.now() })} />}
    {s && <>
    {view.v === 'list' && <List s={s} filter={view.filter} pick={(filter) => smooth(() => setView({ v: 'list', filter }), 'soft')} open={(id) => go({ v: 'case', id })} />}
    {view.v === 'case' && (live || current) && <Case key={view.id + (current?.updatedAt || '')} s={s} live={live} c={live ? undefined : current} busy={busy} openVendor={() => go({ v: 'vendor', id: view.id })} openDoc={(slot) => go({ v: 'doc', id: view.id, slot })} attempt={attempt} reload={load} run={run} runSample={runSample} />}
    {view.v === 'doc' && current && <Doc c={current} slot={view.slot} go={go} />}
    {view.v === 'new' && <New key={view.at || 0} mock={view.mock} s={s} busy={busy} run={run} runSample={runSample} />}
    {view.v === 'rules' && <Rules s={s} attempt={attempt} reload={load} busy={busy} />}
    {view.v === 'tests' && <Tests r={s.results} />}
    {tour && <Tour act={{ reset, dashboard: () => go({ v: 'list', filter: 'All' }), mock: (mock) => go({ v: 'new', mock, at: Date.now() }) }} close={(then) => { setTour(false); if (then) go({ v: 'new' }); }} />}
    </>}
  </>;
}

const download = (name: string, text: string) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };

function List({ s, filter, pick, open }: { s: State; filter: Status | 'All'; pick: (f: Status | 'All') => void; open: (id: string) => void }) {
  const rows = s.cases.filter((c) => filter === 'All' || c.decision.status === filter), n = (f: (c: VendorCase) => boolean) => s.cases.filter(f).length;
  return <main className="wrap"><div className="row" style={{ justifyContent: 'space-between' }}><h2 className="big">Dashboard</h2><button className="btn" disabled={!rows.length} onClick={() => download(`probity-${filter === 'All' ? 'vendors' : filter.toLowerCase().replace(/ /g, '-')}.csv`, toCsv(rows))}>Export CSV</button></div>
    <div className="tiles" role="group" aria-label="Show vendors by status">{(['All', ...FILTERS] as const).map((k) => <button key={k} className="tile" aria-pressed={filter === k} onClick={() => pick(k)}><span>{k !== 'All' && <i className="dot" style={{ background: TILE[k] }} />}{k === 'All' ? 'All vendors' : k}</span><b>{k === 'All' ? s.cases.length : n((c) => c.decision.status === k)}</b></button>)}</div>
    <div className="tbl"><table className="wide"><thead><tr><th style={{ width: '24%' }}>Vendor</th><th style={{ width: '16%' }}>Status</th><th>Reason</th><th style={{ width: '17%' }}>Decided by</th><th style={{ width: '13%' }}>Checked</th></tr></thead><tbody>
      {rows.map((c) => <tr key={c.id}><th scope="row"><button className="link" data-row={c.id} onClick={() => open(c.id)}>{c.form.name}</button></th><td><span className="pill" style={{ background: PILL[c.decision.status][0], color: PILL[c.decision.status][1] }}>{c.decision.status}</span></td><td>{c.decision.reason}</td><td>{c.decision.by}</td><td className="muted">{new Date(c.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td></tr>)}
    </tbody></table></div>
    {!rows.length && <p className="muted" style={{ marginTop: 16 }}>No vendors here right now.</p>}
    <p className="muted small" style={{ marginTop: 16 }}>{n((c) => c.decision.status === 'Approved' && c.decision.by.startsWith('Rule'))} approved by a rule, {n((c) => !!c.decision.owner)} waiting on someone. Documents read using: {s.mode.reader}. Saved in: {s.mode.store}. All vendors are made up.</p></main>;
}

type CaseProps = { s: State; live: Live | null; c?: VendorCase; busy: boolean; openVendor: () => void; openDoc: (s: Slot) => void; attempt: (f: () => Promise<unknown>) => Promise<void>; reload: () => Promise<void>; run: (u: string, i: RequestInit) => Promise<void>; runSample: (k: string) => Promise<void> };
function Case({ s, live, c, busy, openVendor, openDoc, attempt, reload, run, runSample }: CaseProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const form = (live || c)!.form, findings = (live || c)!.findings, docs = (live || c)!.docs, d = c?.decision;
  const [reply, setReply] = useState<boolean | null>(null), canReply = !!c && d?.status !== 'Rejected', showReply = canReply && !!reply, asks = c ? asksFor(c) : [], [copied, setCopied] = useState(false);
  const closeReply = () => { smooth(() => setReply(false), 'soft', () => document.getElementById('add-reply')?.focus({ preventScroll: true })); };
  const openReply = () => { setReply(true); setTimeout(() => { const el = document.getElementById('reply'); el?.scrollIntoView({ block: 'start' }); el?.querySelector('textarea')?.focus({ preventScroll: true }); }, 50); };
  const at = live ? STAGES.indexOf(live.working) : 6;
  const trouble = (st: string) => findings.some((f) => f.stage === st && !['pass', 'note'].includes(f.severity));
  const tail: { title: string; detail: string; color: string }[] = [];
  if (c && d) {
    const ruled = c.settledByRule && s.rules.find((r) => r.id === c.settledByRule);
    if (ruled) tail.push({ title: `Finance approved rule ${ruled.id}`, detail: ruled.text + '.', color: '#4b2bd6' });
    if (c.human) tail.push({ title: { approve_once: 'Finance approved this vendor only', ask_vendor: 'Finance asked the vendor for more', to_risk: 'Finance sent this to Risk', reject: 'Risk confirmed fraud', clear: 'Risk cleared the concern' }[c.human.kind], detail: c.human.kind === 'clear' ? 'All the other checks still apply.' : c.human.kind === 'approve_once' ? 'No new rule was made.' : 'The message is drafted.', color: '#4b2bd6' });
    if (d.status === 'Approved') tail.push({ title: d.by.startsWith('Rule') ? `Approved under ${d.by.toLowerCase()}` : 'Approved', detail: 'Added to the vendor list.', color: DOT.pass });
    else if (d.status === 'Rejected') tail.push({ title: 'Rejected under rule 3', detail: 'The reply does not say what was found.', color: DOT.risk });
    else if (d.owner === 'Risk' && !c.human) tail.push({ title: 'Sent to Risk', detail: 'This can never be approved automatically.', color: DOT.risk });
    else if (d.owner === 'Vendor' && !c.human) tail.push({ title: 'Asked the vendor', detail: 'The message lists exactly what is needed.', color: DOT.vendor });
  }
  const sample = s.samples.find((x) => x.key === c?.sample);
  return <div className={live ? 'wrap cols live' : 'wrap cols'}><main>
    <div className="row" style={{ gap: '4px 14px' }}><h2 className="big" style={{ viewTransitionName: 'vendor' }}>{form.name}</h2><Pill s={live ? 'Checking' : d!.status} />{c && c.round > 1 && <span className="muted">Round {c.round}</span>}{canReply && <button className="btn" style={{ marginLeft: 'auto' }} id="add-reply" disabled={busy} onClick={openReply}>Add vendor reply</button>}</div>
    <p className="muted">{live ? 'Checking this vendor now.' : `${d!.reason.replace(/\.$/, '')}. ${d!.by}.`}</p>
    <ol className="stages">{STAGES.map((st, i) => { const stop = i < at && (st === 'Decide' ? !!d?.owner : trouble(st)), k = i > at ? '' : i === at ? 'now' : stop ? 'stop' : 'done'; return <li key={st} className={k}><b>{st}</b>{i > at ? 'Waiting' : i === at ? 'Working' : stop ? (st === 'Decide' ? `With ${d!.owner}` : 'Found a problem') : 'Done'}</li>; })}</ol>
    <ol>
      {c?.updates?.map((u, i) => <li className="ev" key={u.at}><span><i className="dot" style={{ background: '#4b2bd6' }} /><i className="rail" /></span><div><h3>{u.was === 'Approved' ? 'The vendor sent an update' : 'The vendor replied'}{i === c.updates!.length - 1 ? '' : ' earlier'}</h3>{u.message && <p className="said">{u.message}</p>}<p className="small" style={{ color: 'var(--soft)' }}>{u.changed.length ? `Changed: ${u.changed.join(', ')}. All checks ran again.` : 'No details or documents changed.'} Before this it was {u.was.toLowerCase()}: “{u.wasReason}”.</p></div></li>)}
      {findings.map((f, i) => <li className="ev" key={f.id + i}><span><i className="dot" style={{ background: DOT[f.severity] }} /><i className="rail" /></span><div><h3>{f.title}</h3><p className="small" style={{ color: 'var(--soft)' }}>{f.detail}</p>
        {f.id === 'read' && docs.length > 0 && <div className="row" style={{ marginTop: 8 }}>{docs.map((x) => <button key={x.slot} className="file" disabled={!!live} onClick={() => openDoc(x.slot)}>{SLOT_LABEL[x.slot]}</button>)}</div>}
        {f.why && <button className="link small" aria-expanded={!!open[i]} onClick={() => setOpen({ ...open, [i]: !open[i] })}>{open[i] ? 'Hide reasoning' : 'See reasoning'}</button>}{open[i] && <p className="why">{f.why}</p>}</div></li>)}
      {tail.map((t) => <li className="ev" key={t.title}><span><i className="dot" style={{ background: t.color }} /><i className="rail" /></span><div><h3>{t.title}</h3><p className="small" style={{ color: 'var(--soft)' }}>{t.detail}</p></div></li>)}
    </ol>
    {c && d?.owner === 'Finance' && <Ask c={c} busy={busy} attempt={attempt} reload={reload} rules={s.rules} />}
    {c && d?.owner === 'Risk' && <section className="card plain"><h3>Risk decides</h3><p>Ask the bank to confirm the account, using the message on this page. Reject only if fraud is confirmed.</p>{!canClear(c) && <p>This cannot be cleared while the check still fails. If the vendor sends something new, press Add vendor reply.</p>}<div className="row">{canClear(c) && <button className="btn main" disabled={busy} onClick={() => attempt(async () => { await post(`/api/cases/${c.id}`, { kind: 'clear' }); await reload(); })}>Confirmed safe, clear this</button>}<button className="btn danger" disabled={busy} onClick={() => attempt(async () => { await post(`/api/cases/${c.id}`, { kind: 'reject' }); await reload(); })}>Fraud confirmed, reject</button></div></section>}
    {c && asks.length > 0 && <section className="card ask"><h3>The vendor can fix this</h3><p>Their page asks for only {asks.length === 1 ? 'the one thing' : `the ${asks.length} things`} still needed. When they send it, every check runs again.</p><div className="row"><button className="btn main" disabled={busy} onClick={openVendor}>Open the vendor&rsquo;s page</button><button className="btn" onClick={async () => { await navigator.clipboard?.writeText(`${d!.draft}\n\n${vendorLink(c.id)}`); setCopied(true); }}>{copied ? 'Copied' : 'Copy message with link'}</button></div>{where.local || s.mode.store === 'this browser only' ? <p className="small muted">In this demo the link opens only in this browser.</p> : null}</section>}
    {c && showReply && <Resubmit close={closeReply} c={c} busy={busy} run={run} hasFix={!!sample?.hasFix && c.round === 1 && d?.owner === 'Vendor'} />}
    {c?.settledByRule && d?.status === 'Approved' && <section className="card good"><h3>Rule {c.settledByRule} is live. Test it on similar vendors.</h3><div className="row">{s.samples.filter((x) => ['ravi', 'kiran'].includes(x.key) && x.key !== c.sample).map((x) => <button key={x.key} className="btn" disabled={busy} onClick={() => runSample(x.key)}>{x.name}: {x.hint[0].toLowerCase() + x.hint.slice(1)}</button>)}</div></section>}
  </main><aside>
    <div><h3>Details</h3><dl className="kv" style={{ marginTop: 8 }}>{[['Type', TYPE_LABEL[form.type]], ['Country', COUNTRY_LABEL[form.country]], ['PAN', form.pan || 'Not given'], ['Tax ID', form.taxId || 'Not given'], ['Account', form.account ? `Ends in ${clean(form.account).slice(-4)}` : 'Not given'], ['Account holder', docs.find((x) => x.slot === 'bank')?.fields.holder || 'Not read'], ['Yearly spend', rupees(form.spend)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
    {d && <div><h3 style={{ marginBottom: 8 }}>Draft to the vendor</h3><p className="draft">{d.draft}</p>{d.draftNote && <p className="muted small" style={{ marginTop: 8 }}>{d.draftNote}</p>}<button className="link" onClick={() => navigator.clipboard?.writeText(d.draft)}>Copy message</button></div>}
  </aside></div>;
}

type Effect = { kind: 'refused'; message: string } | { kind: 'question'; question: string } | { kind: 'rule'; rule: DraftRule; changes: Change[]; checked: number };
/** Instruction, one question if needed, a preview of the effect, then a person approves. */
function Instruct({ start, busy, attempt, reload, cancel, more }: { more?: React.ReactNode; start?: string; busy: boolean; attempt: CaseProps['attempt']; reload: () => Promise<void>; cancel?: () => void }) {
  const [text, setText] = useState(start || ''), [r, setR] = useState<Effect | null>(null), [ans, setAns] = useState<{ limit?: string; names?: boolean }>({}), [limit, setLimit] = useState('5 lakh');
  const send = (a: typeof ans, t = text) => attempt(async () => { setAns(a); setR(await post('/api/rules/preview', { text: t, ...a })); });
  const began = useRef(false);
  useEffect(() => { if (start && !began.current) { began.current = true; send({}, start); } });
  const back = () => { setR(null); setAns({}); if (start) cancel?.(); };
  if (!r) return start ? <p>Working out the rule…</p> : <><label className="f">Your instruction<textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Example: send private companies with spend over ₹20 lakh to Finance" /></label><div className="row"><button className="btn main" disabled={busy || !text.trim()} onClick={() => send({})}>Preview the effect</button></div>{more}</>;
  return <><p><strong>You said:</strong> {text}</p>
    {r.kind === 'refused' && <><p className="refuse"><strong>I can't do that.</strong> {r.message}</p><div className="row"><button className="btn" onClick={back}>Go back</button></div></>}
    {r.kind === 'question' && r.question === 'names' && <><p><strong>Must the PAN, GST and account names all match?</strong></p><div className="row"><button className="btn main" data-tour="names" disabled={busy} onClick={() => send({ ...ans, names: true })}>Yes, they must match</button><button className="btn" onClick={back}>Go back</button></div></>}
    {r.kind === 'question' && r.question === 'limit' && <><label className="f">Is there a yearly spend limit for this?<input value={limit} onChange={(e) => setLimit(e.target.value)} /></label><div className="row"><button className="btn main" data-tour="limit" disabled={busy} onClick={() => send({ ...ans, limit })}>Use this limit</button><button className="btn" disabled={busy} onClick={() => send({ ...ans, limit: 'none' })}>No limit</button><button className="btn quiet" onClick={back}>Go back</button></div></>}
    {r.kind === 'rule' && <><div className="inner"><p><strong>The rule I understood</strong></p><p style={{ margin: '6px 0 12px' }}>{r.rule.text}. {r.rule.action === 'approve' && 'Otherwise, stop and ask Finance.'}</p><p><strong>{r.changes.length ? `This affects ${r.changes.length} of ${r.checked} vendors.` : `This changes none of the ${r.checked} vendors checked so far.`}</strong></p>{r.changes.map((c) => <p key={c.id}>{c.name}: {c.from === 'Approved' ? 'already approved, and stays approved. A new vendor like this would stop.' : `${c.from} becomes ${c.to}.`}</p>)}</div>
      <div className="row"><button className="btn main" data-tour="approve-rule" disabled={busy} onClick={() => attempt(async () => { await post('/api/rules', { rule: r.rule }); await reload(); setR(null); setText(''); setAns({}); })}>Approve rule</button><button className="btn" onClick={back}>Change it</button></div></>}
  </>;
}

function Ask({ c, busy, attempt, reload }: { c: VendorCase; busy: boolean; attempt: CaseProps['attempt']; reload: () => Promise<void>; rules: Rule[] }) {
  const main = c.findings.find((f) => f.severity === 'finance')!, only = c.findings.filter((f) => f.severity === 'finance').length === 1, personal = main.id === 'personal-account' && only && !/over the rule/.test(main.title);
  const opts = [personal && ['rule', 'Approve when the names match, and make it a rule.', 'Recommended.'], main.id === 'other-holder' && ['ask_vendor', "Ask for an account in the owner's or business's name.", 'Recommended.'], canApproveOnce(c.findings) && ['approve_once', 'Approve this vendor only.', 'No new rule.'], main.id !== 'other-holder' && ['ask_vendor', personal ? 'Ask for a business account.' : 'Ask the vendor to explain.', 'Drafts a message.'], ['to_risk', 'Send this to Risk.', ''], personal && ['own', 'Give my own instruction.', '']].filter(Boolean) as string[][];
  const [pick, setPick] = useState(opts[0][0]), [mode, setMode] = useState('');
  return <section className="card ask"><h3>{personal ? 'How should I handle personal accounts for sole proprietors?' : `${main.title}. What should I do?`}</h3>
    {mode ? <><Instruct start={mode === 'rule' ? RECOMMENDED : undefined} busy={busy} attempt={attempt} reload={reload} cancel={() => setMode('')} />{mode === 'own' && <button className="link" onClick={() => setMode('')}>Back to the choices</button>}</>
      : <><div>{opts.map(([k, a, b]) => <label className="opt" key={k}><input type="radio" name="choice" checked={pick === k} onChange={() => setPick(k)} /><span><strong>{a}</strong> {b}</span></label>)}</div><div className="row"><button className="btn main" data-tour="confirm" disabled={busy} onClick={() => (pick === 'rule' || pick === 'own' ? setMode(pick) : attempt(async () => { await post(`/api/cases/${c.id}`, { kind: pick }); await reload(); }))}>Confirm</button></div></>}
  </section>;
}

function Files({ need, onPick }: { need?: Slot[]; onPick?: (k: Slot, f?: File) => void }) { return <div className={onPick ? "files" : "grid"}>{(need || SLOTS).map((k) => <label className="f" key={k}><span>{k === 'bank' ? 'Cancelled cheque' : SLOT_LABEL[k]}{k === 'inc' && <span className="muted"> (private companies)</span>}</span><input type="file" name={`doc-${k}`} accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => onPick?.(k, e.target.files?.[0])} /></label>)}</div>; }
function Fields({ f }: { f?: VendorForm }) {
  return <div className="grid"><label className="f">Vendor name<input name="name" required defaultValue={f?.name} /></label>
    <label className="f">Business type<select name="type" defaultValue={f?.type || 'private'}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="f">Country<select name="country" defaultValue={f?.country || 'IN'}>{Object.entries(COUNTRY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="f">City<input name="city" defaultValue={f?.city} /></label><label className="f">PAN<input name="pan" defaultValue={f?.pan} /></label><label className="f">GST number or tax ID<input name="taxId" defaultValue={f?.taxId} /></label>
    <label className="f">Bank account number<input name="account" defaultValue={f?.account} inputMode="numeric" /></label><label className="f">IFSC<input name="ifsc" defaultValue={f?.ifsc} /></label><label className="f">Yearly spend (₹)<input name="spend" defaultValue={f?.spend || ''} inputMode="numeric" /></label></div>;
}
/** Splits a form into its typed details and its files. File inputs are named doc-pan, doc-gst and doc-bank. */
const pack = (el: HTMLFormElement) => { const out = new FormData(), form: Record<string, string> = {}; for (const [k, v] of new FormData(el)) { if (typeof v === 'string') form[k] = v; else if (v.size) out.set(k.replace('doc-', ''), v); } out.set('form', JSON.stringify(form)); return out; };

function Resubmit({ c, busy, run, hasFix, close }: { close: () => void; c: VendorCase; busy: boolean; run: CaseProps['run']; hasFix: boolean }) {
  const url = `/api/cases/${c.id}/resubmit`;
  const fixMock = c.round === 1 && c.decision.owner === 'Vendor' && c.form.name === 'Coastal Marine Tools' ? async () => { const fd = new FormData(); fd.set('form', '{}'); fd.set('bank', await mockFile('5-wrong-document', 'corrected-cheque')); await run(url, { body: fd }); } : null;
  return <section className="card plain" id="reply"><div className="row" style={{ justifyContent: 'space-between' }}><h3>Vendor reply</h3><button type="button" className="shut" aria-label="Close vendor reply" onClick={close}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button></div><p>Add only what they sent. This case continues, and everything else is kept.{c.decision.status === 'Approved' && ' New bank details on an approved vendor go to Risk first.'}{c.decision.owner === 'Risk' && ' Risk still has to clear its concern.'}</p>
    {hasFix && <div><button className="btn main" disabled={busy} onClick={() => run(url, { headers: { 'content-type': 'application/json' }, body: '{}' })}>Use the sample correction</button></div>}
    {fixMock && <div><button className="btn main" disabled={busy} onClick={fixMock}>Use the mock corrected cheque</button></div>}
    <form style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={(e) => { e.preventDefault(); const el = e.currentTarget, fd = pack(el); fd.set('message', (el.elements.namedItem('message') as HTMLTextAreaElement).value); run(url, { body: fd }); }}><label className="f">What they said (optional)<textarea name="message" rows={3} maxLength={1000} placeholder="Example: we moved our account to a new branch, so the IFSC has changed" /></label><Files /><details><summary>Correct the form details</summary><div style={{ marginTop: 12 }}><Fields f={c.form} /></div></details><div><button className="btn" disabled={busy}>Save and check again</button> <button type="button" className="btn quiet" onClick={close}>Cancel</button></div></form></section>;
}

type Sheet = 'form' | Slot;
const SHEETS: [Sheet, string][] = [['form', 'Form'], ['pan', 'PAN card'], ['gst', 'GST'], ['bank', 'Cheque'], ['inc', 'Incorporation']];

/** Shows a chosen file straight from the browser, before anything is uploaded. */
function Preview({ files, at, setAt }: { files: Partial<Record<Sheet, File>>; at: Sheet; setAt: (k: Sheet) => void }) {
  const f = files[at], [src, setSrc] = useState(''), name = SHEETS.find(([k]) => k === at)![1];
  useEffect(() => { if (!f) { setSrc(''); return; } const u = URL.createObjectURL(f); setSrc(u); return () => URL.revokeObjectURL(u); }, [f]);
  return <aside className="preview" aria-label="Document preview"><h3>Document preview</h3>
    <div className="seg">{SHEETS.map(([k, label]) => <button type="button" key={k} data-tour={files[k] ? `tab-${k}` : undefined} aria-pressed={k === at} disabled={!files[k]} onClick={() => setAt(k)}>{label}</button>)}</div>
    <div className="paper">{f && src ? (f.type.startsWith('image/') ? <img src={src} alt={`${name}, ${f.name}`} /> : f.type === 'application/pdf' ? <iframe key={src} src={`${src}#toolbar=0&navpanes=0&view=FitH`} title={`${name}, ${f.name}`} /> : <p className="muted">This file is not a PDF or photo.</p>) : <p className="muted">Add a document, or fill mock info, to see it here.</p>}</div>
    {f && <p className="muted small">{f.name}</p>}</aside>;
}

function New({ s, busy, run, runSample, mock }: { s: State; busy: boolean; run: CaseProps['run']; runSample: (k: string) => Promise<void>; mock?: string }) {
  const [form, setForm] = useState<VendorForm | undefined>(), [note, setNote] = useState(''), [n, setN] = useState(0), [files, setFiles] = useState<Partial<Record<Sheet, File>>>({}), [at, setAt] = useState<Sheet>('form'), [which, setWhich] = useState(mock || MOCKS[0].key), [filling, setFilling] = useState(false), [way, setWay] = useState<'mock' | 'folder'>('mock');
  const el = useRef<HTMLFormElement>(null), began = useRef(false);
  const add = (k: Sheet, f?: File) => { setFiles((x) => ({ ...x, [k]: f })); if (f) setAt(k); };
  const fill = async (f?: File, done = 'Details filled in. Check them, then add the documents.') => {
    add('form', f); if (!f) return; setNote('Reading the form…');
    const fd = new FormData(); fd.set('file', f);
    const r = await api('/api/form', { method: 'POST', body: fd }), j = await r.json();
    if (r.ok) { setForm(j.form); setN((x) => x + 1); setNote(done); } else setNote(j.message);
  };
  const put = (name: string, f?: File) => { const i = el.current?.elements.namedItem(name) as HTMLInputElement | null; if (i) { const d = new DataTransfer(); if (f) d.items.add(f); i.files = d.files; } };
  const fillMock = async (key: string) => {
    setFilling(true);
    try {
      const [reg, pan, gst, bank, inc] = await Promise.all(['registration-form', 'pan-card', 'gst-certificate', 'cancelled-cheque', ...(MOCKS.find((m) => m.key === key)?.company ? ['certificate-of-incorporation'] : [])].map((x) => mockFile(key, x)));
      put('reg', reg); put('doc-pan', pan); put('doc-gst', gst); put('doc-bank', bank); put('doc-inc', inc);
      await fill(reg, 'Mock details and documents added. Press Check this vendor.'); setFiles({ form: reg, pan, gst, bank, inc }); setAt('form');
    } catch (e) { setNote((e as Error).message); } finally { setFilling(false); }
  };
  const gathered = (g: Gathered, all: Map<string, File>) => {
    const f = (k: Slot) => (g.docs[k] ? all.get(g.docs[k]!) : undefined), reg = [...all.values()].find((x) => x.name === g.from.name && x.type === 'application/pdf');
    put('reg'); for (const k of SLOTS) put(`doc-${k}`, f(k));
    setForm(g.form); setN((x) => x + 1); setNote(''); setFiles({ form: reg && !SLOTS.some((k) => f(k) === reg) ? reg : undefined, pan: f('pan'), gst: f('gst'), bank: f('bank'), inc: f('inc') }); setAt(SLOTS.find((k) => f(k)) || 'form');
  };
  useEffect(() => { if (mock && !began.current) { began.current = true; fillMock(mock); } }); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="wrap"><h2 className="big">Check a vendor</h2><p className="muted" style={{ marginTop: 4 }}>Fill mock info, gather a messy folder, or upload your own made-up documents. <a href={`${BASE}/packs/probity-test-documents.zip`} download>Download the test documents</a></p>
    <div className="split"><main>
      <form ref={el} className="stack" onSubmit={(e) => { e.preventDefault(); const fd = pack(e.currentTarget); fd.delete('reg'); run('/api/run', { body: fd }); }}>
        <div className="seg" role="group" aria-label="How to start"><button type="button" aria-pressed={way === 'mock'} onClick={() => setWay('mock')}>Mock vendor</button><button type="button" aria-pressed={way === 'folder'} onClick={() => setWay('folder')}>Messy folder</button></div>
        <div hidden={way !== 'folder'}><Gather busy={busy || filling} setBusy={setFilling} onDone={gathered} /></div>
        <section className="card plain mock" hidden={way !== 'mock'}><label className="f">Mock vendor<select value={which} onChange={(e) => setWhich(e.target.value)}>{MOCKS.map((m) => <option key={m.key} value={m.key}>{m.name}: {m.hint}</option>)}</select></label><button type="button" className="btn" disabled={busy || filling} onClick={() => fillMock(which)}>{filling ? 'Filling…' : 'Fill mock info'}</button></section>
        <label className="f">Registration form PDF. It fills in the details for you.<input type="file" name="reg" accept="application/pdf" onChange={(e) => fill(e.target.files?.[0])} /></label>{note && <p role="status" className="note">{note}</p>}
        <Fields key={n} f={form} /><Files onPick={add} /><div><button className="btn main" data-tour={filling ? undefined : 'submit'} disabled={busy || filling}>Check this vendor</button></div></form>
    </main><Preview files={files} at={at} setAt={setAt} /></div>
    <h3 style={{ margin: '40px 0 10px', fontSize: 19 }}>Or run a ready-made vendor in one click</h3>
    <div>{s.samples.filter((x) => x.live).map((x) => <button key={x.key} className="pick" disabled={busy} onClick={() => runSample(x.key)}><b>{x.name}</b><span className="muted">{x.hint}</span></button>)}</div></div>;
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
      : d.kind === 'inc' ? [row('Company name', x.companyName, sameName(x.companyName, by('gst').legalName), `GST certificate: ${by('gst').legalName || 'not read'}`), row('Company number (CIN)', x.cin, validCin(x.cin), 'Format checked, not looked up'), ...(x.pan ? [row('PAN', x.pan, clean(x.pan) === clean(f.pan), `Form: ${f.pan || 'not given'}`)] : [])]
      : d.kind === 'cheque' ? [row('Account number', x.account, clean(x.account) === clean(f.account) && !c.findings.some((q) => q.id === 'shared-account'), c.findings.some((q) => q.id === 'shared-account') ? 'Another vendor uses this account' : `Form: ${f.account}`), row('Account holder', x.holder, sameName(x.holder, f.name) || (f.type !== 'sole' && sameName(x.holder, by('gst').legalName)), f.type === 'sole' ? `Business: ${f.name}. Owner: ${by('pan').name || 'not read'}` : `Registered name: ${by('gst').legalName || 'not read'}`), row('IFSC', x.ifsc, clean(x.ifsc) === clean(f.ifsc), `Form: ${f.ifsc || 'not given'}`)] : [];
  return <main className="wrap"><button className="link" onClick={() => go({ v: 'case', id: c.id })}>Back to {f.name}</button>
    <div className="row" style={{ margin: '10px 0 20px' }}>{c.docs.map((q) => <button key={q.slot} className="btn" aria-pressed={q.slot === d.slot} style={q.slot === d.slot ? { background: '#1b1b22', color: '#fff' } : {}} onClick={() => go({ v: 'doc', id: c.id, slot: q.slot })}>{SLOT_LABEL[q.slot]}</button>)}</div>
    <div className="docs"><figure>{file && (/\.(png|jpe?g|webp)$/i.test(d.fileName) ? <img src={file} alt={`${SLOT_LABEL[d.slot]} from ${f.name}`} /> : <iframe src={`${file}#toolbar=0&view=FitH`} title={`${SLOT_LABEL[d.slot]} from ${f.name}`} />)}<figcaption className="muted small">{d.fileName}. Read by {{ gemini: 'Gemini', text: "the file's own text", saved: 'a saved reading', none: 'nothing: it could not be read' }[d.reader]}.</figcaption></figure>
      <section><h2 style={{ fontSize: 19, marginBottom: 10 }}>What Probity read, and what it compared</h2>{!d.readable && <p className="refuse">{d.problem}</p>}{d.kind === 'unknown' && d.readable && <p>This is not a document I recognise.</p>}{d.kind !== 'unknown' && d.kind !== (slot === 'bank' ? 'cheque' : slot) && <p className="refuse" style={{ marginBottom: 12 }}>This is not the document that was asked for.</p>}{rows.map((r) => <div className="chk" key={r.k}><span><span className="muted small">{r.k}</span><br /><strong>{r.v}</strong><br /><span className="small">{r.note}</span></span><strong style={{ color: r.ok ? 'var(--ok)' : 'var(--warn)' }}>{!r.ok ? 'Look here' : r.k.includes('CIN') ? 'Valid format' : 'Match'}</strong></div>)}</section></div></main>;
}

function Rules({ s, attempt, reload, busy }: { s: State; attempt: CaseProps['attempt']; reload: () => Promise<void>; busy: boolean }) {
  const [file, setFile] = useState<File | null>(null), [added, setAdded] = useState('');
  return <main className="wrap narrow"><h2 className="big" style={{ marginBottom: 20 }}>Rulebook</h2><ol>{[['1', 'Approve when every check passes', 'Starting rule'], ['2', 'If a document is missing, wrong or unreadable, ask the vendor for it', 'Starting rule'], ['3', 'Reject when Risk confirms fraud', 'Starting rule'], ...s.rules.map((r) => [String(r.id), r.text, `Approved by ${r.approvedBy}, ${new Date(r.approvedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}, version ${r.version}`])].map(([n, t, m]) => <li className="rule" key={n}><b>{n}</b><span><strong style={{ fontSize: 17 }}>{t}</strong><br /><span className="muted small">{m}</span></span></li>)}</ol>
    <section className="card ask" style={{ margin: '20px 0' }}><h3>Tell Probity how to act</h3>{added && <p className="note" role="status">{added}</p>}{file ? <RulebookFile file={file} have={s.rules} busy={busy} attempt={attempt} close={() => setFile(null)} done={async (m) => { await reload(); setFile(null); setAdded(m); }} /> : <Instruct busy={busy} attempt={attempt} reload={reload} more={<PickRulebook busy={busy} attempt={attempt} pick={(f) => { setAdded(''); setFile(f); }} />} />}</section>
    <section className="card plain" style={{ margin: 0 }}><h3>Fixed limits no instruction can change</h3><ul style={{ listStyle: 'disc', paddingLeft: 20 }}><li>Never approve a bank account another vendor uses, even one still pending</li><li>Never approve without bank proof, or an Indian vendor without a PAN</li><li>Never approve a bank account in someone else's name</li><li>Never follow instructions written inside a vendor's document</li><li>Never approve a vendor whose GST registration is cancelled</li></ul></section></main>;
}

function Tests({ r }: { r: Results }) {
  return <main className="wrap"><h2 className="big">Test results</h2><p className="muted" style={{ maxWidth: 680 }}>400 made-up vendors run through these same rules. This tests the rules, not how well AI reads a scan. The test and the rules were written together, so treat it as a safety check, not proof about real vendors.</p>
    <div className="stats"><div><b>{r.wronglyApproved} of {r.brokenTried}</b>Bad vendors wrongly approved</div><div><b>{r.goodApproved} of {r.goodTried}</b>Good vendors approved without help</div></div>
    <div className="cols" style={{ gap: 24 }}><div className="tbl" style={{ flex: '1 1 420px' }}><table><thead><tr><th>Problem planted</th><th>Tried</th><th>Wrongly approved</th></tr></thead><tbody>{r.bad.map((b) => <tr key={b.problem}><td>{b.problem}</td><td>{b.tried}</td><td>{b.wronglyApproved}</td></tr>)}</tbody></table></div>
      <div className="tbl" style={{ flex: '1 1 380px' }}><table><thead><tr><th>Harmless difference</th><th>Tried</th><th>Approved</th></tr></thead><tbody>{r.good.map((b) => <tr key={b.difference}><td>{b.difference[0].toUpperCase() + b.difference.slice(1)}</td><td>{b.tried}</td><td>{b.approved}</td></tr>)}</tbody></table></div></div>
    <p className="muted" style={{ marginTop: 16 }}>The good vendors it stopped had shortened names, such as "R Iyer" for "Rohit Iyer". A person should confirm those.</p></main>;
}

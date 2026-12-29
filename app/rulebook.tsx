'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, BASE, STATIC } from '@/lib/api';
import type { Change } from '@/lib/impact';
import { judge, type Answer, type Rulebook } from '@/lib/rulebook';
import type { Rule } from '@/lib/types';

type Attempt = (f: () => Promise<unknown>) => Promise<void>;
const MOCK = `${BASE}/mock/Vendor-approval-rules.pdf`;
const send = async (url: string, init: RequestInit) => { const r = await api(url, { method: 'POST', ...init }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'Something went wrong. Try again.'); return j; };
const json = (body: unknown): RequestInit => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Sits under the instruction box: a whole file of rules instead of one sentence. */
export function PickRulebook({ busy, attempt, pick }: { busy: boolean; attempt: Attempt; pick: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const mock = () => attempt(async () => { const r = await fetch(MOCK); if (!r.ok) throw new Error('The mock rulebook could not be loaded. Try again.'); pick(new File([await r.blob()], 'Vendor-approval-rules.pdf', { type: 'application/pdf' })); });
  return <div className="whole"><h3>Or add a whole rulebook</h3><p>Use a PDF, Word or text file{STATIC ? '' : ', or a photo'}. You see every rule before anything is added.</p>
    <div className="row"><input ref={input} type="file" hidden aria-label="Rulebook file" accept={`.pdf,.docx,.txt,.md${STATIC ? '' : ',.png,.jpg,.jpeg,.webp'}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f); }} />
      <button className="btn" disabled={busy} onClick={() => input.current?.click()}>Upload a rulebook</button><button className="btn" disabled={busy} onClick={mock}>Use a mock rulebook</button><a className="small" href={MOCK} download>Download the mock file</a></div></div>;
}

/** The preview: what each line became, what it would change, then a person adds the ticked rules. */
export function RulebookFile({ file, have, busy, attempt, close, done }: { file: File; have: Rule[]; busy: boolean; attempt: Attempt; close: () => void; done: (message: string) => Promise<void> }) {
  const [book, setBook] = useState<Rulebook | null>(null), [bad, setBad] = useState(''), [answers, setAnswers] = useState<Answer[]>([]), [tick, setTick] = useState<Record<number, boolean>>({}), [effect, setEffect] = useState<{ changes: Change[]; checked: number } | null>(null), [limit, setLimit] = useState<Record<number, string>>({}), [link, setLink] = useState('');
  useEffect(() => { const u = URL.createObjectURL(file); setLink(u); return () => URL.revokeObjectURL(u); }, [file]);
  useEffect(() => { let on = true; const fd = new FormData(); fd.set('file', file); send('/api/rulebook', { body: fd }).then((b) => { if (on) setBook(b); }).catch((e) => { if (on) setBad(e.message); }); return () => { on = false; }; }, [file]);
  const lines = useMemo(() => (book ? judge(book.clauses, answers, have) : []), [book, answers, have]);
  const all = lines.map((l, i) => ({ l, i, quote: book!.clauses[i].quote }));
  const chosen = all.flatMap(({ l, i }) => (l.kind === 'rule' && (tick[i] ?? !l.leftOut) ? [l.rule] : [])), key = JSON.stringify(chosen);
  useEffect(() => {
    let on = true; setEffect(null);
    if (key !== '[]') send('/api/rules/preview', json({ rules: JSON.parse(key) })).then((e) => { if (on) setEffect(e); }).catch((e) => { if (on) setBad(e.message); });
    return () => { on = false; };
  }, [key]);
  const answer = (i: number, a: Answer) => setAnswers((x) => { const n = [...x]; n[i] = { ...n[i], ...a }; return n; });
  const name = <a href={link} target="_blank" rel="noreferrer">{file.name}</a>;

  if (bad) return <><p className="refuse" role="alert">{bad}</p><div className="row"><button className="btn" onClick={close}>Go back</button></div></>;
  if (!book) return <p role="status">Reading {file.name}…</p>;
  const rules = all.filter((x) => x.l.kind === 'rule'), asks = all.filter((x) => x.l.kind === 'question'), rest = all.filter((x) => x.l.kind === 'have' || x.l.kind === 'no'), n = chosen.length;
  return <><p>I read {all.length} {all.length === 1 ? 'line' : 'lines'} in {name}. Nothing is added until you press the button below.</p>
    {book.more > 0 && <p className="refuse">I read only the first {all.length}. {book.more} more {book.more === 1 ? 'was' : 'were'} not read.</p>}
    {!!rules.length && <div className="inner lines"><h3>Rules to add</h3>{rules.map(({ l, i, quote }) => l.kind === 'rule' && <label className="line" key={i}><input type="checkbox" checked={tick[i] ?? !l.leftOut} onChange={(e) => setTick({ ...tick, [i]: e.target.checked })} /><span><strong>{l.rule.text}</strong><q>{quote}</q>{l.leftOut && <em>This rule cannot include: {l.leftOut}. Tick it only if that is fine.</em>}</span></label>)}</div>}
    {!!asks.length && <div className="inner lines"><h3>I need an answer first</h3>{asks.map(({ l, i, quote }) => l.kind === 'question' && <div className="line" key={i}><span /><span><strong>{l.question === 'names' ? 'Must the PAN, GST and account names all match?' : 'Is there a yearly spend limit for this?'}</strong><q>{quote}</q>
      <span className="row">{l.question === 'names' ? <button className="btn" onClick={() => answer(i, { names: true })}>Yes, they must match</button> : <><input className="amount" aria-label="Yearly spend limit" value={limit[i] ?? '5 lakh'} onChange={(e) => setLimit({ ...limit, [i]: e.target.value })} /><button className="btn" onClick={() => answer(i, { limit: limit[i] ?? '5 lakh' })}>Use this limit</button><button className="btn" onClick={() => answer(i, { limit: 'none' })}>No limit</button></>}</span></span></div>)}</div>}
    {!!rest.length && <div className="inner lines"><h3>Not added</h3>{rest.map(({ l, i, quote }) => (l.kind === 'have' || l.kind === 'no') && <div className="line" key={i}><i className={l.kind} aria-hidden="true">{l.kind === 'have' ? '✓' : '×'}</i><span><strong>{l.message}</strong><q>{quote}</q></span></div>)}</div>}
    {n > 0 && <div className="inner" aria-live="polite">{!effect ? <p>Working out the effect…</p> : <><p><strong>{effect.changes.length ? `${n === 1 ? 'This rule affects' : `These ${n} rules affect`} ${effect.changes.length} of ${effect.checked} vendors.` : `${n === 1 ? 'This rule changes' : `These ${n} rules change`} none of the ${effect.checked} vendors checked so far.`}</strong></p>{effect.changes.map((c) => <p key={c.id}>{c.name}: {c.from === 'Approved' ? 'already approved, and stays approved. A new vendor like this would stop.' : `${c.from} becomes ${c.to}.`}</p>)}</>}</div>}
    <div className="row">{!!(rules.length || asks.length) && <button className="btn main" disabled={busy || !n || !effect} onClick={() => attempt(async () => { const r = await send('/api/rules', json({ rules: chosen })) as { rules: Rule[] }; await done(r.rules.length === 1 ? `Rule ${r.rules[0].id} is added.` : `Rules ${r.rules[0].id} ${r.rules.length === 2 ? 'and' : 'to'} ${r.rules.at(-1)!.id} are added.`); })}>{n ? `Add ${n} rule${n === 1 ? '' : 's'}` : 'Tick a rule to add'}</button>}<button className="btn" disabled={busy} onClick={close}>{rules.length || asks.length ? 'Cancel' : 'Go back'}</button></div></>;
}

'use client';
import { useEffect, useMemo, useState } from 'react';

/** "How it works": one vendor at a time travels through the same stages the app runs. */
type Who = 'Vendor' | 'AI' | 'Rules' | 'Person';
type Node = 'receive' | 'read' | 'complete' | 'cross' | 'bank' | 'decide' | 'vendor' | 'risk' | 'finance' | 'approved' | 'rejected';
type Step = { on: Node[]; via: string[]; who: Who; title: string; text: string; here: string; bad?: boolean };

const NODES: Record<Node, { name: string; sub: string; who: Who }> = {
  receive: { name: '1. Receive', sub: 'Form and documents', who: 'Vendor' }, read: { name: '2. Read', sub: 'AI copies the details', who: 'AI' }, complete: { name: '3. Complete', sub: 'Is anything missing?', who: 'Rules' },
  cross: { name: '4. Cross-check', sub: 'Do they all agree?', who: 'Rules' }, bank: { name: '5. Bank and risk', sub: 'Whose account is it?', who: 'Rules' }, decide: { name: '6. Decide', sub: 'One result', who: 'Rules' },
  vendor: { name: 'Pending', sub: 'The vendor is asked', who: 'Vendor' }, risk: { name: 'With Risk', sub: 'A person investigates', who: 'Person' }, finance: { name: 'Needs attention', sub: 'Finance decides', who: 'Person' },
  approved: { name: 'Approved', sub: 'Ready to be paid', who: 'Rules' }, rejected: { name: 'Rejected', sub: 'Only by a person', who: 'Person' },
};
const COLOR: Record<Who, string> = { Vendor: '#0f7c80', AI: '#4b2bd6', Rules: '#33415c', Person: '#b85c00' };
const MAIN: Node[] = ['receive', 'read', 'complete', 'cross', 'bank', 'decide'];

const ABOUT: Partial<Record<Node, Pick<Step, 'who' | 'title' | 'text'>>> = {
  receive: { who: 'Vendor', title: 'The vendor sends a form and documents', text: 'It can be a neat form, or a messy folder of files that Probity sorts out first.' },
  read: { who: 'AI', title: 'Gemini reads every document', text: 'It copies names and numbers from PDFs, scans and photos. It never decides anything.' },
  complete: { who: 'Rules', title: 'Is everything here?', text: 'Fixed rules look for missing, unreadable or wrong documents.' },
  cross: { who: 'Rules', title: 'Do the documents agree?', text: 'Fixed rules compare the names, PAN, GST number and company number across every file.' },
  bank: { who: 'Rules', title: 'Whose bank account is it?', text: 'Fixed rules check who holds the account, and whether another vendor already uses it.' },
  decide: { who: 'Rules', title: 'One result, with reasons', text: 'The same findings always give the same result.' },
};
const main = (here: Record<string, string>, bad: Node[] = []): Step[] => MAIN.map((n, i) => ({ on: [n], via: i ? [`${MAIN[i - 1]}-${n}`] : [], ...ABOUT[n]!, here: here[n], bad: bad.includes(n) }));

const STORIES: { key: string; label: string; vendor: string; mock: string; steps: Step[] }[] = [
  { key: 'clean', label: 'Clean vendor', vendor: 'Green Valley Organics', mock: '1-clean-vendor', steps: [
    ...main({ receive: 'It sends a form and four documents.', read: 'The PAN, GST number, company number and bank account are read.', complete: 'All four documents are here.', cross: 'The PAN is inside the GST number, and the names match.', bank: 'The account is in the company’s name, and nobody else uses it.', decide: 'Nothing is wrong.' }),
    { on: ['approved'], via: ['decide-approved'], who: 'Rules', title: 'Approved, with nobody involved', text: 'The vendor joins the approved list, and a message is ready to send.', here: 'Approved under rule 1.' }] },
  { key: 'asks', label: 'Personal bank account', vendor: 'Deshmukh Electricals', mock: '3-personal-account', steps: [
    ...main({ receive: 'It sends a form and three documents.', read: 'The bank account is in the name of Suresh Deshmukh.', complete: 'All three documents are here.', cross: 'The PAN and GST both belong to Suresh Deshmukh.', bank: 'It is the owner’s personal account, and no rule covers that.', decide: 'It does not guess. It goes to Finance.' }, ['bank']),
    { on: ['finance'], via: ['decide-finance'], who: 'Person', title: 'Finance answers once', text: 'The answer can become a rule. Probity shows which vendors it affects before anyone approves it.', here: 'Finance allows it when all the names match and spend is under ₹5 lakh.' },
    { on: ['approved'], via: ['finance-approved'], who: 'Rules', title: 'Approved by the new rule', text: 'The next vendor like this will not need to stop.', here: 'Approved under rule 4.' }] },
  { key: 'wrong', label: 'Wrong document', vendor: 'Coastal Marine Tools', mock: '5-wrong-document', steps: [
    ...main({ receive: 'It sends a form and three documents.', read: 'One file is not what it should be.', complete: 'A second PAN card was sent instead of the cheque.', cross: 'The PAN and GST certificate agree.', bank: 'There is no bank proof to check yet.', decide: 'It needs one thing from the vendor.' }, ['complete']),
    { on: ['vendor'], via: ['decide-vendor'], who: 'Vendor', title: 'The vendor is asked for what is missing', text: 'The message lists exactly what is needed, and nothing else.', here: 'It asks only for the cancelled cheque.' },
    { on: ['read', 'complete', 'cross', 'bank', 'decide'], via: ['vendor-read', 'read-complete', 'complete-cross', 'cross-bank', 'bank-decide'], who: 'Rules', title: 'The vendor replies, and every check runs again', text: 'The same case continues. The other documents are kept.', here: 'The right cheque arrives, and it matches.' },
    { on: ['approved'], via: ['decide-approved'], who: 'Rules', title: 'Approved on the second round', text: 'The history of the case stays on the page.', here: 'Approved under rule 1.' }] },
  { key: 'shared', label: 'Shared bank account', vendor: 'Trident Print Services', mock: '6-shared-bank-account', steps: [
    ...main({ receive: 'It sends a form and three documents.', read: 'Everything is readable.', complete: 'All three documents are here.', cross: 'The names, PAN and GST number all match.', bank: 'Metro Print Works already gave this same bank account.', decide: 'No rule can ever approve this. It goes to Risk.' }, ['bank']),
    { on: ['risk'], via: ['decide-risk'], who: 'Person', title: 'Risk investigates', text: 'Risk confirms the account with the bank. A new document from the vendor cannot clear the concern.', here: 'The message to the vendor does not mention the concern.' },
    { on: ['rejected'], via: ['risk-rejected'], who: 'Person', title: 'Rejected only if fraud is confirmed', text: 'Probity never rejects a vendor by itself, because a wrong rejection loses a real supplier.', here: 'If Risk confirms fraud it is rejected. Until then it stays pending.' }] },
];

type Shape = { box: string; w: number; h: number; at: Record<Node, [number, number]>; edge: Record<string, string>; words: { t: string; x: number; y: number; a: 'start' | 'middle' | 'end' }[] };
const row = (i: number) => 77 + i * 193, drop = (x: number) => `M1042 87V132Q1042 144 1030 144H${x + 12}Q${x} 144 ${x} 156V206`;
const WIDE: Shape = {
  box: '0 0 1120 408', w: 152, h: 74, at: { receive: [row(0), 50], read: [row(1), 50], complete: [row(2), 50], cross: [row(3), 50], bank: [row(4), 50], decide: [row(5), 50], vendor: [270, 247], risk: [527, 247], finance: [784, 247], approved: [1042, 247], rejected: [527, 366] },
  edge: { ...Object.fromEntries(MAIN.slice(1).map((n, i) => [`${MAIN[i]}-${n}`, `M${row(i) + 76} 50H${row(i + 1) - 80}`])), 'decide-approved': 'M1042 87V206', 'decide-finance': drop(784), 'decide-risk': drop(527), 'decide-vendor': drop(310), 'vendor-read': 'M234 210V91', 'finance-approved': 'M860 247H962', 'risk-rejected': 'M527 284V325' },
  words: [{ t: 'Vendor replies', x: 222, y: 182, a: 'end' }, { t: 'Allowed', x: 911, y: 236, a: 'middle' }, { t: 'Fraud confirmed', x: 540, y: 309, a: 'start' }, { t: 'All clear', x: 1030, y: 182, a: 'end' }],
};
const down = (i: number) => 42 + i * 98;
const TALL: Shape = {
  box: '0 0 360 1010', w: 152, h: 70, at: { receive: [180, down(0)], read: [180, down(1)], complete: [180, down(2)], cross: [180, down(3)], bank: [180, down(4)], decide: [180, down(5)], vendor: [92, 680], finance: [268, 680], risk: [92, 820], approved: [268, 820], rejected: [92, 960] },
  edge: { ...Object.fromEntries(MAIN.slice(1).map((n, i) => [`${MAIN[i]}-${n}`, `M180 ${down(i) + 35}V${down(i + 1) - 39}`])), 'decide-vendor': 'M180 567V594Q180 604 170 604H102Q92 604 92 614V641', 'decide-finance': 'M180 567V594Q180 604 190 604H258Q268 604 268 614V641', 'decide-risk': 'M180 567V740Q180 750 170 750H102Q92 750 92 760V781', 'decide-approved': 'M180 567V810Q180 820 186 820H188', 'vendor-read': 'M16 680H14Q6 680 6 670V150Q6 140 16 140H100', 'finance-approved': 'M268 715V781', 'risk-rejected': 'M92 855V921' },
  words: [{ t: 'Vendor replies', x: 14, y: 400, a: 'start' }, { t: 'Allowed', x: 278, y: 752, a: 'start' }, { t: 'Fraud confirmed', x: 102, y: 892, a: 'start' }],
};

export function Flow({ tryIt }: { tryIt: (mock: string) => void }) {
  const [which, setWhich] = useState(0), [i, setI] = useState(0), [play, setPlay] = useState(false), [tall, setTall] = useState(false);
  const story = STORIES[which], step = story.steps[i], last = story.steps.length - 1, g = tall ? TALL : WIDE;
  useEffect(() => {
    const m = matchMedia('(max-width:820px)'), fit = () => setTall(m.matches); fit(); m.addEventListener('change', fit);
    setPlay(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    return () => m.removeEventListener('change', fit);
  }, []);
  useEffect(() => { if (!play) return; if (i === last) { setPlay(false); return; } const t = setTimeout(() => setI(i + 1), 3400 + step.via.length * 250); return () => clearTimeout(t); }, [play, i, last, step]);
  const past = useMemo(() => { const seen = story.steps.slice(0, i); return { nodes: new Map(seen.flatMap((x) => x.on.map((n) => [n, x.bad] as const))), edges: new Set(seen.flatMap((x) => x.via)) }; }, [story, i]);
  const choose = (k: number) => { setWhich(k); setI(0); setPlay(true); }, move = (n: number) => { setPlay(false); setI(Math.max(0, Math.min(last, n))); };
  const jump = (n: Node) => { const k = story.steps.findIndex((x) => x.on.includes(n)); if (k >= 0) move(k); };

  return <main className="wrap flow">
    <h2 className="big">How it works</h2>
    <p className="lead">Every vendor goes through the same six steps. AI reads, fixed rules decide, and people handle what is unclear. Pick a vendor and follow it.</p>
    <div className="seg" role="group" aria-label="Choose a vendor to follow">{STORIES.map((x, k) => <button key={x.key} aria-pressed={k === which} onClick={() => choose(k)}>{x.label}</button>)}</div>
    <div className="chart">
      <svg viewBox={g.box} className={tall ? 'tall' : ''} role="img" aria-label={`Flowchart. Receive, Read, Complete, Cross-check, Bank and risk, Decide. Then Approved, Needs attention, With Risk or Pending. Now at step ${i + 1} of ${last + 1}: ${step.title}.`}>
        <defs>{[['off', '#c5c5d0'], ['on', '#4b2bd6']].map(([id, c]) => <marker key={id} id={`tip-${id}`} viewBox="0 0 8 8" refX="5" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill={c} /></marker>)}</defs>
        {Object.entries(g.edge).map(([id, d]) => <path key={id} d={d} className="edge" markerEnd="url(#tip-off)" />)}
        {Object.entries(g.edge).filter(([id]) => past.edges.has(id) && !step.via.includes(id)).map(([id, d]) => <path key={id} d={d} className="edge done" markerEnd="url(#tip-on)" />)}
        {step.via.map((id, k) => <g key={`${which}-${i}-${id}-${tall}`} style={{ '--wait': `${k * 0.45}s` } as React.CSSProperties}><path d={g.edge[id]} pathLength={1} className="edge now" /><circle r={7} className="bead" style={{ offsetPath: `path('${g.edge[id]}')` }} /></g>)}
        {g.words.map((x) => <text key={x.t} x={x.x} y={x.y} textAnchor={x.a} className="word">{x.t}</text>)}
        {(Object.keys(NODES) as Node[]).map((n) => { const [x, y] = g.at[n], k = step.on.indexOf(n), now = k >= 0, was = past.nodes.has(n), bad = now ? step.bad : past.nodes.get(n), c = COLOR[NODES[n].who], reach = story.steps.some((z) => z.on.includes(n));
          return <g key={n} transform={`translate(${x - g.w / 2} ${y - g.h / 2})`} className={`node${now ? ' now' : was ? ' was' : ''}`} style={{ '--wait': `${now && step.via.length ? k * 0.45 + 0.35 : 0}s`, '--c': bad ? '#c76a00' : c, cursor: reach ? 'pointer' : 'default' } as React.CSSProperties} onClick={() => jump(n)}>
            <rect className="halo" x={-5} y={-5} width={g.w + 10} height={g.h + 10} rx={13} /><rect className="face" width={g.w} height={g.h} rx={9} /><rect x={0} y={14} width={4} height={g.h - 28} rx={2} fill={c} className="who" />
            <text x={15} y={g.h / 2 - 5} className="name">{NODES[n].name}</text><text x={15} y={g.h / 2 + 15} className="sub">{NODES[n].sub}</text>
            {was && !now && <g transform={`translate(${g.w - 11} 11)`}><circle r={9} fill={bad ? '#c76a00' : '#1f8a5b'} />{bad ? <path d="M0 -4.5V1M0 4V4.2" className="mark" /> : <path d="M-4 0L-1 3L4 -3" className="mark" />}</g>}
          </g>; })}
      </svg>
      <ul className="key">{(Object.keys(COLOR) as Who[]).map((k) => <li key={k}><i style={{ background: COLOR[k] }} />{{ Vendor: 'Vendor', AI: 'AI', Rules: 'Fixed rules', Person: 'Finance or Risk' }[k]}</li>)}</ul>
    </div>
    <section className="now-card" aria-live={play ? 'off' : 'polite'}>
      <div className="prog" aria-hidden="true"><i style={{ width: `${((i + 1) / (last + 1)) * 100}%` }} /></div>
      <div key={`${which}-${i}`} className="say"><p className="muted small">Step {i + 1} of {last + 1}</p><h3>{step.title}</h3><p>{step.text}</p><p className="here" style={{ borderColor: step.bad ? '#c76a00' : COLOR[step.who] }}><b>{story.vendor}:</b> {step.here}</p></div>
      <div className="row"><button className="btn" disabled={i === 0} onClick={() => move(i - 1)}>Back</button>{i === last ? <button className="btn" onClick={() => choose(which)}>Play again</button> : <button className="btn" onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Play'}</button>}<button className="btn" disabled={i === last} onClick={() => move(i + 1)}>Next</button><button className="btn main" onClick={() => tryIt(story.mock)}>Run this vendor yourself</button></div>
    </section>
  </main>;
}

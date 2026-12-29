'use client';
import { useEffect, useState } from 'react';
import { BASE } from '@/lib/api';

/** The front page. The clips in public/clips are recordings of the app itself: see scripts/record-clips.mjs. */
const CLIPS = [
  { key: 'clean', title: 'A clean vendor is approved', text: 'Every document agrees, so nobody has to step in.' },
  { key: 'asks', title: 'An unusual one stops and asks', text: 'You answer once, and it becomes a rule.' },
  { key: 'change', title: 'Changed bank details go to Risk', text: 'Even when the vendor was already approved.' },
  { key: 'rulebook', title: 'A whole rulebook is added at once', text: 'You see every rule before it is saved.' },
];
/** The fine-line rosette printed on cheques, drawn from a formula. */
const rosette = (R: number, r: number, d: number, turns: number) => {
  let p = '';
  for (let i = 0; i <= turns * 90; i++) { const t = (i / 90) * 2 * Math.PI, k = (R - r) / r; p += `${i ? 'L' : 'M'}${((R - r) * Math.cos(t) + d * Math.cos(k * t)).toFixed(1)} ${((R - r) * Math.sin(t) - d * Math.sin(k * t)).toFixed(1)}`; }
  return p;
};
const LINES = [rosette(300, 77, 180, 77), rosette(210, 53, 150, 53)];

export function Home({ open, tour, how }: { open: () => void; tour: () => void; how: () => void }) {
  const [at, setAt] = useState(0), [still, setStill] = useState(false), [ready, setReady] = useState(false), clip = CLIPS[at];
  useEffect(() => { setReady(true); setStill(matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  return <main className="home">
    <section className="hero">
      <svg className="guil" viewBox="-420 -420 840 840" aria-hidden="true">{ready && LINES.map((d, i) => <path key={i} d={d} />)}</svg>
      <h2>Check first. Pay later.</h2>
      <div className="stage">
        <div className="pitch">
          <p>Probity checks a new vendor’s PAN, GST and bank details before the first payment. When it isn’t sure, it asks you.</p>
          <div className="row"><button className="btn go" onClick={open}>Open the app</button><button className="btn ghost" onClick={tour}><i className="play" aria-hidden="true" />Walk me through</button></div>
          <div className="tales" role="group" aria-label="Choose a recording">{CLIPS.map((c, i) => <button key={c.key} aria-pressed={i === at} onClick={() => { setAt(i); setStill(false); }}><b>{c.title}</b><span>{c.text}</span></button>)}</div>
        </div>
        <figure className="screen"><img key={clip.key} src={`${BASE}/clips/${clip.key}.${still ? 'png' : 'gif'}`} width={1300} height={812} onLoad={() => CLIPS.forEach((c) => { new Image().src = `${BASE}/clips/${c.key}.gif`; })} alt={`Recording of Probity: ${clip.title.toLowerCase()}`} />
          <figcaption>Recorded in the app with made-up vendors.<button onClick={() => setStill(!still)}>{still ? 'Play' : 'Pause'}</button></figcaption></figure>
      </div>
    </section>
    <section className="how">
      <div><h3>AI reads</h3><p>Gemini copies the names and numbers from PDFs, scans and photos. It never decides.</p></div>
      <div><h3>Rules compare</h3><p>Fixed checks match the PAN, GST number, names and bank account, and look for shared accounts.</p></div>
      <div><h3>People decide</h3><p>Anything unclear stops for Finance or Risk, with the reason and a message to the vendor.</p></div>
      <div className="more"><button className="btn main" onClick={how}>See how it works, step by step</button></div>
    </section>
  </main>;
}

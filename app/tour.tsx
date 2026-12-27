'use client';
import { useEffect, useRef, useState } from 'react';

/** A self-playing example. It presses the app's real buttons, so what it shows is a real run. */
export type TourActions = { reset: () => Promise<void>; dashboard: () => void; mock: (key?: string) => void };
type Now = { step: number; title: string; text: string };
const TOTAL = 8, STOP = 'stopped';
const find = (name: string) => document.querySelector<HTMLElement>(`[data-tour="${name}"]:not(:disabled)`);
const status = () => document.querySelector('.pill')?.textContent;
const heading = () => document.querySelector('h2.big')?.textContent;

export function Tour({ act, close }: { act: TourActions; close: (then?: 'new') => void }) {
  const [now, setNow] = useState<Now | null>(null), [paused, setPaused] = useState(false), [end, setEnd] = useState<'' | 'done' | 'failed'>('');
  const ctl = useRef({ stop: false, paused: false, next: false }), box = useRef<HTMLDivElement>(null);
  const leave = (then?: 'new') => { ctl.current.stop = true; document.querySelectorAll('.spot').forEach((e) => e.classList.remove('spot')); close(then); };
  useEffect(() => { const c = ctl.current; c.stop = false; box.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); }; window.addEventListener('keydown', esc); return () => { c.stop = true; window.removeEventListener('keydown', esc); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tick = async () => { await new Promise((r) => setTimeout(r, 100)); if (ctl.current.stop) throw new Error(STOP); };
  const hold = async (ms: number) => { for (let t = 0; t < ms;) { await tick(); if (ctl.current.next) { ctl.current.next = false; return; } if (!ctl.current.paused) t += 100; } };
  const until = async (ok: () => unknown, ms = 60000) => { for (let t = 0; !ok(); t += 100) { if (t > ms) throw new Error('timeout'); await tick(); } };
  const show = (el: Element | null) => el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const say = async (step: number, title: string, text: string, ms: number) => { setNow({ step, title, text }); await hold(ms); };
  const press = async (name: string) => { await until(() => find(name)); const el = find(name)!; show(el); el.classList.add('spot'); await hold(1100); el.classList.remove('spot'); (find(name) || el).click(); };

  const play = async () => {
    try {
      setNow({ step: 1, title: 'The dashboard', text: 'Getting a fresh demo ready.' });
      await act.reset(); act.dashboard();
      await say(1, 'The dashboard', 'Every vendor is listed with a status, a reason and who decided.', 4500);
      act.mock('3-personal-account'); await until(() => find('tab-bank') && find('submit'));
      await say(2, 'A new vendor applies', 'Deshmukh Electricals sent a form and three documents. The documents are on the right.', 3500);
      for (const t of ['tab-pan', 'tab-gst', 'tab-bank']) { find(t)?.click(); await hold(1700); }
      await press('submit');
      setNow({ step: 3, title: 'Reading and checking', text: 'Probity reads each document, then fixed rules compare the details. Each step appears as it finishes.' });
      await until(() => heading() === 'Deshmukh Electricals' && status() && status() !== 'Checking'); await hold(3000);
      await until(() => find('confirm')); show(document.querySelector('.card.ask'));
      await say(4, 'It stops and asks', 'The owner uses a personal bank account and no rule covers that. Probity does not guess.', 5500);
      setNow({ step: 5, title: 'You decide the rule', text: 'You choose to allow it when all the names match. Before anything changes, Probity shows the rule and which vendors it affects.' });
      await press('confirm');
      for (let i = 0; i < 3; i++) { await until(() => find('names') || find('limit') || find('approve-rule')); if (find('approve-rule')) break; await press(find('names') ? 'names' : 'limit'); await until(() => !find('names') && !find('limit')); }
      show(document.querySelector('.card.ask')); await hold(5000); await press('approve-rule');
      await until(() => status() === 'Approved'); window.scrollTo({ top: 0 });
      await say(6, 'Approved by your rule', 'The case finishes, and the page shows which rule approved it.', 5000);
      act.mock('4-account-in-another-name'); await until(() => heading() === 'Check a vendor' && find('tab-bank') && find('submit')); find('tab-bank')?.click();
      await say(7, 'A vendor that looks similar', 'Pillai Stationery is also run by one person, but the cheque belongs to someone else: Vivek Menon.', 5000);
      await press('submit'); await until(() => heading() === 'Pillai Stationery' && status() && status() !== 'Checking');
      await say(7, 'The rule does not stretch', 'The names do not match, so your new rule does not apply. It stops for a person.', 6000);
      act.dashboard(); setNow({ step: 8, title: 'That is the whole process', text: 'One vendor approved by your rule and one stopped for a person. Now try your own.' }); setEnd('done');
    } catch (e) { if ((e as Error).message !== STOP) { setEnd('failed'); setNow((n) => ({ step: n?.step || 1, title: 'The walkthrough stopped', text: 'A step took too long. Wait a minute, then start it again.' })); } }
  };

  return <><div className="shade" aria-hidden="true" /><div className="tour" role="dialog" aria-label="Walkthrough" tabIndex={-1} ref={box}>
    {now ? <><div className="prog" aria-hidden="true"><i style={{ width: `${(now.step / TOTAL) * 100}%` }} /></div><div aria-live="polite"><p className="muted small">Step {now.step} of {TOTAL}</p><h3>{now.title}</h3><p>{now.text}</p></div>
      <div className="row">{end ? <>{end === 'done' && <button className="btn main" onClick={() => leave('new')}>Try it yourself</button>}<button className="btn" onClick={() => leave()}>Close</button></> : <><button className="btn" onClick={() => { ctl.current.paused = !paused; setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</button><button className="btn" onClick={() => { ctl.current.next = true; }}>Next</button><button className="btn quiet" onClick={() => leave()}>Stop</button></>}</div></>
      : <><h3>Watch a full example</h3><p>Probity checks two vendors by itself, in about a minute. This resets the demo first, so vendors you added will be removed.</p><div className="row"><button className="btn main" onClick={play}>Start</button><button className="btn" onClick={() => leave()}>Cancel</button></div></>}
  </div></>;
}

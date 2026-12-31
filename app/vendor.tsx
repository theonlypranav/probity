'use client';
import { useState } from 'react';
import { api, BASE } from '@/lib/api';
import { asksFor, type Key } from '@/lib/asks';
import { MOCK_FIX, mockFile } from '@/lib/mock';
import { SLOT_LABEL, TYPE_LABEL, type VendorCase } from '@/lib/types';

const LABEL: Record<Key, string> = { name: 'Vendor name', type: 'Business type', country: 'Country', city: 'City', pan: 'PAN', taxId: 'GST number or tax ID', account: 'Bank account number', ifsc: 'IFSC', spend: 'Expected yearly spend (₹)' };
export const vendorLink = (id: string) => `${location.origin}${location.pathname}#vendor/${id}`;

/** What the vendor sees: only what is still needed. It never shows checks, other vendors or a Risk concern. */
export function VendorPage({ c, reload, back }: { c?: VendorCase; reload: () => Promise<void>; back: () => void }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState(false);
  const asks = c ? asksFor(c) : [], fields = [...new Set(asks.flatMap((a) => a.fields))], slots = [...new Set(asks.flatMap((a) => a.slots))], fix = c && c.round === 1 ? MOCK_FIX[c.form.name] : undefined;
  const send = async (make: () => Promise<FormData> | FormData) => {
    setBusy(true); setErr('');
    try {
      const fd = await make(); fd.set('from', 'vendor');
      const r = await api(`/api/cases/${c!.id}/resubmit`, { method: 'POST', body: fd });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'That could not be sent. Try again.');
      const last = JSON.parse((await r.text()).trim().split('\n').pop()!); if (last.t === 'error') throw new Error('That could not be checked. Try again in a minute.');
      setSent(true); await reload(); window.scrollTo(0, 0);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const mock = async () => { const fd = new FormData(); fd.set('form', JSON.stringify(fix!.form || {})); if (fix!.bank) fd.set('bank', await mockFile(fix!.key, fix!.bank)); if (fix!.gst) fd.set('gst', await mockFile(fix!.key, fix!.gst)); return fd; };
  const read = (el: HTMLFormElement) => { const fd = new FormData(), form: Record<string, string> = {}; for (const [k, v] of new FormData(el)) { if (k === 'message') fd.set(k, v); else if (typeof v === 'string') form[k] = v; else if (v.size) fd.set(k, v); } fd.set('form', JSON.stringify(form)); return fd; };
  const status = c?.decision.status, done = status === 'Approved';
  return <><header className="top vtop"><h1 className="logo">Probity</h1><span className="muted">Vendor page</span><span className="right"><button className="btn" onClick={back}>Back to the team&rsquo;s view</button></span></header>
    <main className="wrap vpage">
      {!c ? <><h2 className="big">This link does not work here</h2><p>In this demo, vendors are saved in the browser that checked them. Open the link in that same browser.</p></>
        : busy ? <div role="status"><h2 className="big">Checking what you sent</h2><p>This takes a few seconds. Please keep this page open.</p><div className="vbar" aria-hidden="true"><i /></div></div>
        : asks.length ? <><p className="muted">{c.form.name}</p><h2 className="big">{sent ? 'Thank you. We still need ' : 'We need '}{asks.length === 1 ? 'one thing' : `${asks.length} things`} from you</h2><p>Please send only what is listed here. We already have the rest.</p>
          <ol className="asks">{asks.map((a) => <li key={a.id}>{a.text.replace(/\.?$/, '.')}</li>)}</ol>
          {err && <p className="refuse" role="alert">{err}</p>}
          <form key={c.updatedAt} className="stack card plain" onSubmit={(e) => { e.preventDefault(); const fd = read(e.currentTarget); send(() => fd); }}>
            {fields.length > 0 && <div className="grid two">{fields.map((k) => <label className="f" key={k}>{LABEL[k]}{k === 'type' ? <select name={k} defaultValue={c.form.type}>{Object.entries(TYPE_LABEL).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select> : <input name={k} defaultValue={String(c.form[k] || '')} />}</label>)}</div>}
            {slots.map((k) => <label className="f" key={k}>{k === 'bank' ? 'Cancelled cheque' : SLOT_LABEL[k]} (PDF or photo)<input type="file" name={k} accept="application/pdf,image/png,image/jpeg,image/webp" /></label>)}
            <label className="f">Anything we should know? (optional)<textarea name="message" rows={2} maxLength={1000} /></label>
            <div className="row"><button className="btn main">Send</button>{fix && <button type="button" className="btn" onClick={() => send(mock)}>Demo: send the mock correction</button>}</div>
          </form></>
        : <><p className="muted">{c.form.name}</p><h2 className="big">{done ? 'You are all set' : status === 'Rejected' ? 'Your registration is closed' : sent ? 'Thank you, we have it' : 'Nothing is needed from you right now'}</h2><p>{done || status === 'Rejected' ? c.decision.draft : 'We are confirming one detail and will reply shortly.'}</p><div><button className="btn main" onClick={back}>See it in the team&rsquo;s view</button></div></>}
      <p className="muted small">This is a demo with made-up vendors. <a href={`${BASE}/packs/probity-test-documents.zip`} download>Download the test documents</a></p>
    </main></>;
}

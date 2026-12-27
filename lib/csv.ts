import { clean } from './ids';
import { COUNTRY_LABEL, TYPE_LABEL, type VendorCase } from './types';
/** Quotes every value. A value that a spreadsheet could run as a formula gets a leading apostrophe. */
const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
const HEAD = ['Vendor', 'Status', 'Reason', 'Decided by', 'Business type', 'Country', 'City', 'PAN', 'Tax ID', 'Account ending', 'IFSC', 'Yearly spend (INR)', 'Documents', 'Rounds', 'First submitted', 'Last checked', 'Message to vendor'];
export function toCsv(cases: VendorCase[]): string {
  const rows = cases.map((c) => [c.form.name, c.decision.status, c.decision.reason, c.decision.by, TYPE_LABEL[c.form.type], COUNTRY_LABEL[c.form.country], c.form.city, c.form.pan, c.form.taxId, clean(c.form.account).slice(-4), c.form.ifsc, c.form.spend, c.docs.length, c.round, c.createdAt, c.updatedAt, c.decision.draft]);
  return '\uFEFF' + [HEAD, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

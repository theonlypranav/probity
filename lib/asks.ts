/** What the vendor's own page asks for: only the items still open, and only the boxes that fix them. */
import type { Slot, VendorCase, VendorForm } from './types';
export type Key = keyof VendorForm;
export interface Ask { id: string; text: string; fields: Key[]; slots: Slot[] }
const FIX: Record<string, [Key[], Slot[]]> = {
  'tax-country': [['taxId'], []], 'tax-format': [['taxId'], []], 'pan-format': [['pan'], []], 'pan-form': [['pan'], ['pan']], 'gst-format': [['taxId'], []], 'gst-form': [['taxId'], ['gst']],
  'type-pan': [['type'], ['pan']], 'type-gst': [['type'], ['gst']], 'cin-format': [[], ['inc']], 'type-cin': [['type'], ['inc']], 'gst-state': [['taxId', 'city'], ['gst']], 'gst-cancelled': [['taxId'], ['gst']],
  'account-format': [['account'], []], 'ifsc-format': [['ifsc'], []], 'ifsc-bank': [['ifsc'], ['bank']], 'account-form': [['account'], ['bank']], 'ifsc-form': [['ifsc'], ['bank']],
};
export function asksFor(c: Pick<VendorCase, 'decision' | 'findings' | 'form'>): Ask[] {
  if (c.decision.owner !== 'Vendor') return [];
  const out = c.findings.filter((f) => f.severity === 'vendor').map((f): Ask => {
    const doc = f.id.match(/^(?:missing|wrong|unreadable)-(pan|gst|bank|inc)$/)?.[1] as Slot | undefined;
    const [fields, slots] = doc ? [[], [doc]] as [Key[], Slot[]] : f.id === 'form-incomplete' ? [(['name', 'account', 'spend'] as Key[]).filter((k) => !c.form[k]), []] as [Key[], Slot[]] : FIX[f.id] || [[], []];
    const t = f.ask || f.title; return { id: f.id, text: t[0].toUpperCase() + t.slice(1), fields, slots };
  });
  if (out.length) return out;
  // Finance asked for something itself.
  const account = c.findings.some((f) => f.id === 'personal-account' || f.id === 'other-holder');
  return [{ id: 'finance', text: c.decision.draft, fields: account ? ['account', 'ifsc'] : [], slots: account ? ['bank'] : [] }];
}

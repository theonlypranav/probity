import { evaluate } from './engine';
import type { DraftRule } from './instruct';
import type { Rule, Status, VendorCase } from './types';
export interface Change { id: string; name: string; from: Status; to: Status }
/** Replays every vendor with the new rules added, and reports what would change. */
export function impact(cases: VendorCase[], rules: Rule[], drafts: DraftRule[]): Change[] {
  const next = [...rules, ...drafts.map((d, i) => ({ ...d, id: 9999 + i, approvedBy: '', approvedAt: '', version: 1 }))];
  return cases.flatMap((c) => {
    const to = evaluate({ id: c.id, form: c.form, docs: c.docs, others: cases, rules: next, hold: c.hold }, c.human).decision.status;
    return to !== c.decision.status ? [{ id: c.id, name: c.form.name, from: c.decision.status, to }] : [];
  });
}

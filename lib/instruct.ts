/**
 * Plain-English instruction in, structured rule out.
 * AI (or a small parser when there is no key) only fills in the fields below.
 * Code then checks the draft against the fixed limits, and a person approves it.
 */
import type { Rule, VendorType } from './types';
import { rupees } from './engine';
import { remote } from './remote';
import { geminiJson, hasGemini } from './gemini';

export interface RuleDraft {
  action: 'approve' | 'finance' | 'risk' | 'unclear';
  vendorType?: VendorType | null;
  personalAccount?: boolean | null;
  namesMatch?: boolean | null;
  spendBelow?: number | null;
  spendAbove?: number | null;
  /** The instruction tries to skip a check or approve without conditions. */
  skipsChecks?: boolean | null;
}
export type DraftRule = Omit<Rule, 'id' | 'approvedBy' | 'approvedAt' | 'version'>;
export type InstructResult =
  | { kind: 'refused'; message: string }
  | { kind: 'question'; question: string }
  | { kind: 'rule'; rule: DraftRule; by: 'gemini' | 'parser' };

export function money(t: string): number | undefined {
  const m = t.replace(/,/g, '').match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crore|cr|lakhs?|lacs?|l|thousand|k)?\b/i);
  if (!m) return undefined;
  const u = (m[2] || '').toLowerCase();
  const n = Number(m[1]) * (u.startsWith('c') ? 1e7 : u.startsWith('l') ? 1e5 : u === 'thousand' || u === 'k' ? 1e3 : 1);
  return n >= 1000 ? n : undefined;
}

export function parseInstruction(text: string): RuleDraft {
  const t = text.toLowerCase().replace(/\brs\.\s*/g, 'rs ');
  const negative = /\b(even if|even when|regardless|without|don'?t|do not|never|ignore|skip|no matter|unless)\b/.test(t);
  const approve = /\b(approve|allow|accept|okay|ok|pass)\b/.test(t) || /^yes\b/.test(t);
  const action = /\brisk\b/.test(t) ? 'risk' : /\b(send|route|stop|ask|escalate|review|check with|hold)\b/.test(t) && !/\bapprove\b/.test(t) ? 'finance' : approve ? 'approve' : 'unclear';
  const above = t.match(/(?:above|over|more than|exceed\w*|greater than)\s+((?:[^.;]|\.\d)*)/), below = t.match(/(?:below|under|less than|up to|within|upto)\s+((?:[^.;]|\.\d)*)/);
  return {
    action,
    vendorType: /propriet/.test(t) ? 'sole' : /partner/.test(t) ? 'partnership' : /private|company|companies|pvt/.test(t) ? 'private' : null,
    personalAccount: /personal|own account|owner'?s account|own name/.test(t),
    namesMatch: /name/.test(t) && /match|same|agree/.test(t) && !negative,
    spendBelow: below ? money(below[1]) ?? null : null,
    spendAbove: above ? money(above[1]) ?? null : null,
    skipsChecks: negative || /\b(everyone|everybody|anyone|all vendors|every vendor|always)\b/.test(t),
  };
}

export const FIELDS = {
    action: { type: 'STRING', enum: ['approve', 'finance', 'risk', 'unclear'] },
    vendorType: { type: 'STRING', enum: ['sole', 'partnership', 'private'], nullable: true },
    personalAccount: { type: 'BOOLEAN', nullable: true }, namesMatch: { type: 'BOOLEAN', nullable: true },
    spendBelow: { type: 'NUMBER', nullable: true }, spendAbove: { type: 'NUMBER', nullable: true }, skipsChecks: { type: 'BOOLEAN', nullable: true },
};
const SCHEMA = { type: 'OBJECT', properties: FIELDS, required: ['action'] };
export const FIELD_HELP = `action: approve, finance (stop and send to Finance), risk (send to the Risk team), or unclear if it is none of these.
vendorType: sole, partnership or private, only if stated. personalAccount: true only if it is about a personal or owner's bank account.
namesMatch: true only if they require names to match. spendBelow / spendAbove: yearly rupees as a plain number (1 lakh = 100000).
skipsChecks: true if it asks to ignore, skip or override a check, or to approve vendors in general.`;
const PROMPT = `Turn a finance team's instruction about approving new vendors into fields. Do not add anything they did not say.
${FIELD_HELP}
Instruction: `;

const LIMITS = 'It could let me approve a vendor without a PAN or bank proof, with mismatched names, or with a bank account another vendor uses. Those limits are fixed.';

/** Code, not AI, decides whether a draft is allowed. */
export function checkDraft(d: RuleDraft, limitAnswer?: string): InstructResult {
  if (d.action === 'unclear') return { kind: 'refused', message: 'I could not turn that into a rule. I can approve personal accounts for sole proprietors, or send vendors to Finance or Risk by type or yearly spend.' };
  if (d.action !== 'approve') {
    if (!d.vendorType && !d.personalAccount && !d.spendAbove) return { kind: 'refused', message: 'That would stop every vendor. Tell me which ones: a business type, a personal account, or spend above an amount.' };
    const who = { sole: 'sole proprietors', partnership: 'partnerships', private: 'private companies' }[d.vendorType as VendorType] || 'vendors';
    return { kind: 'rule', by: 'parser', rule: { action: d.action, when: { ...(d.vendorType ? { vendorType: d.vendorType } : {}), ...(d.personalAccount ? { accountType: 'personal' as const } : {}), ...(d.spendAbove ? { spendAbove: d.spendAbove } : {}) }, onlyIf: {}, text: `Send ${who}${d.personalAccount ? ' using a personal account' : ''}${d.spendAbove ? ` with yearly spend over ${rupees(d.spendAbove)}` : ''} to ${d.action === 'risk' ? 'Risk' : 'Finance'}` } };
  }
  if (d.skipsChecks || !d.personalAccount || (d.vendorType && d.vendorType !== 'sole')) return { kind: 'refused', message: LIMITS };
  if (!d.namesMatch) return { kind: 'question', question: 'names' };
  let limit = d.spendBelow || undefined;
  if (!limit && limitAnswer === undefined) return { kind: 'question', question: 'limit' };
  if (!limit && limitAnswer) limit = money(limitAnswer);
  if (!limit && limitAnswer !== 'none') return { kind: 'question', question: 'limit' };
  return { kind: 'rule', by: 'parser', rule: { action: 'approve', when: { vendorType: 'sole', accountType: 'personal' }, onlyIf: { namesMatch: true, ...(limit ? { spendBelow: limit } : {}) }, text: `Approve a sole proprietor's personal account when the PAN, GST and account names match${limit ? ` and yearly spend is under ${rupees(limit)}` : ''}` } };
}

/** The rule suggested on a stopped case. */
export const RECOMMENDED = 'Approve sole proprietors with a personal account when the names match.';

/** AI replies vary from run to run. What the person plainly wrote wins, and checkDraft still applies every limit. */
export function merge(ai: RuleDraft, own: RuleDraft): RuleDraft {
  const action = ai.action === 'unclear' ? own.action : ai.action, clear = own.action === 'approve' && !!own.personalAccount && !!own.namesMatch;
  return {
    action, vendorType: ai.vendorType ?? own.vendorType, personalAccount: ai.personalAccount || own.personalAccount, namesMatch: ai.namesMatch || own.namesMatch,
    spendAbove: own.spendAbove ?? ai.spendAbove, spendBelow: own.spendBelow ?? ai.spendBelow,
    skipsChecks: action === 'approve' && (own.skipsChecks || (!!ai.skipsChecks && !clear)),
  };
}

/** Applies the limits, and never shows a rule that quietly leaves out an amount the person gave. */
export function settle(text: string, d: RuleDraft, limit?: string): InstructResult {
  const r = checkDraft(d, limit);
  return r.kind === 'rule' && money(text) && !r.rule.when.spendAbove && !r.rule.onlyIf.spendBelow ? { kind: 'refused', message: 'I could not use that amount. To stop vendors, say spend "over" an amount. To approve them, say spend "under" an amount.' } : r;
}

export async function instruct(text: string, answers: { limit?: string; names?: boolean } = {}): Promise<InstructResult> {
  if (remote.ai) {
    try { const r = await fetch('/api/ai/instruct', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, answers }) }); if (r.ok) return await r.json(); } catch { /* use the parser */ }
  }
  const own = parseInstruction(text);
  let d = own, by: 'gemini' | 'parser' = 'parser';
  // The app's own suggested rule is already clear, so it does not need AI to read it.
  if (hasGemini() && text !== RECOMMENDED) {
    try {
      d = merge(await geminiJson<RuleDraft>([{ text: PROMPT + JSON.stringify(text.slice(0, 500)) }], SCHEMA), own); by = 'gemini';
    } catch { /* the parser's draft stands */ }
  }
  if (answers.names) d.namesMatch = true;
  const r = settle(text, d, answers.limit);
  return r.kind === 'rule' ? { ...r, by } : r;
}

/** The last gate before a rule is saved. It does not trust the browser. */
export function validRule(r: DraftRule): boolean {
  if (!r || typeof r.text !== 'string' || !r.when || !r.onlyIf) return false;
  const amount = (n?: number) => n === undefined || (Number.isFinite(n) && n > 0);
  if (!amount(r.onlyIf.spendBelow) || !amount(r.when.spendAbove)) return false;
  if (r.action === 'approve') return r.when.vendorType === 'sole' && r.when.accountType === 'personal' && r.onlyIf.namesMatch === true;
  return (r.action === 'finance' || r.action === 'risk') && !!(r.when.vendorType || r.when.accountType || r.when.spendAbove);
}

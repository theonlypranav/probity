export type VendorType = 'sole' | 'partnership' | 'private';
export type Country = 'IN' | 'GB' | 'US' | 'AE' | 'SG';
export type Slot = 'pan' | 'gst' | 'bank' | 'inc';
export const SLOTS: Slot[] = ['pan', 'gst', 'bank', 'inc'];
export type DocKind = 'pan' | 'gst' | 'cheque' | 'inc' | 'unknown';

export interface VendorForm {
  name: string;
  type: VendorType;
  country: Country;
  city: string;
  pan: string;
  taxId: string;
  account: string;
  ifsc: string;
  spend: number; // rupees a year
}

export interface DocFields {
  name?: string; // name on a PAN card
  pan?: string;
  legalName?: string;
  tradeName?: string;
  gstin?: string;
  constitution?: string;
  companyName?: string; // name on a certificate of incorporation
  cin?: string;
  holder?: string;
  account?: string;
  ifsc?: string;
}

export interface DocReading {
  slot: Slot;
  fileName: string;
  fileUrl?: string;
  kind: DocKind;
  readable: boolean;
  reader: 'gemini' | 'text' | 'saved' | 'none';
  fields: DocFields;
  /** Text in the document that is addressed to an automated reader. */
  suspiciousText?: string;
  problem?: string;
}

export type Stage = 'Receive' | 'Read' | 'Complete' | 'Cross-check' | 'Bank and risk' | 'Decide';
/** pass: fine. note: harmless. vendor: the vendor must fix it. finance: a person judges it. risk: Risk investigates. */
export type Severity = 'pass' | 'note' | 'vendor' | 'finance' | 'risk';

export interface Finding {
  id: string;
  stage: Stage;
  severity: Severity;
  title: string;
  detail: string;
  why?: string;
  /** What to ask the vendor for. Only on vendor findings. */
  ask?: string;
  /** Set when an approved rule settled this finding. */
  ruleId?: number;
}

export type Status = 'Approved' | 'Needs attention' | 'Pending' | 'Rejected';
export type Owner = 'Finance' | 'Risk' | 'Vendor' | null;

export interface Rule {
  id: number;
  text: string;
  when: { vendorType?: VendorType; accountType?: 'personal'; spendAbove?: number };
  onlyIf: { namesMatch?: boolean; spendBelow?: number };
  action: 'approve' | 'finance' | 'risk';
  approvedBy: string;
  approvedAt: string;
  version: number;
}

export interface Decision {
  status: Status;
  owner: Owner;
  reason: string;
  by: string;
  draft: string;
  draftNote?: string;
}

export interface HumanAction {
  kind: 'approve_once' | 'ask_vendor' | 'to_risk' | 'reject' | 'clear';
  by: 'Finance' | 'Risk';
  at: string;
}

export interface Hold { title: string; detail: string }
export interface VendorUpdate { at: string; message?: string; changed: string[]; was: Status; wasReason: string }

export interface VendorCase {
  id: string;
  sample?: string;
  form: VendorForm;
  docs: DocReading[];
  findings: Finding[];
  decision: Decision;
  human?: HumanAction;
  /** The rule Finance approved while this case was waiting. */
  settledByRule?: number;
  round: number;
  /** A concern Risk has not cleared. New documents alone never remove it. */
  hold?: Hold;
  /** What the vendor sent later, oldest first. */
  updates?: VendorUpdate[];
  createdAt: string;
  updatedAt: string;
}

export const TYPE_LABEL: Record<VendorType, string> = { sole: 'Sole proprietor', partnership: 'Partnership', private: 'Private company' };
export const COUNTRY_LABEL: Record<Country, string> = { IN: 'India', GB: 'United Kingdom', US: 'United States', AE: 'United Arab Emirates', SG: 'Singapore' };
export const SLOT_LABEL: Record<Slot, string> = { pan: 'PAN card', gst: 'GST certificate', bank: 'Bank proof', inc: 'Certificate of incorporation' };

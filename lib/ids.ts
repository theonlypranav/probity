import type { Country, VendorType } from './types';

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const clean = (s = '') => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const validPan = (s: string) => /^[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]$/.test(clean(s));

/** The last character of a GST number is a check digit over the first fourteen. */
export function gstCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}

export function gstProblem(raw: string): string | null {
  const g = clean(raw);
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return 'It is not in the format of a GST number.';
  const state = Number(g.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97)) return 'Its first two digits are not a state code.';
  if (gstCheckDigit(g.slice(0, 14)) !== g[14]) return 'Its last character does not fit the rest, so at least one character is wrong.';
  return null;
}
export const looksIndianGst = (s: string) => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(clean(s));
export const panInGst = (g: string) => clean(g).slice(2, 12);

export const validIfsc = (s: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean(s));
export const validAccount = (s: string) => /^[0-9]{9,18}$/.test(clean(s));

/** The fourth letter of a PAN says what kind of holder it belongs to. */
export const PAN_HOLDER: Record<string, string> = { P: 'an individual', C: 'a company', F: 'a firm or LLP', H: 'a family (HUF)', A: 'an association', T: 'a trust', B: 'a body of individuals', G: 'a government body', J: 'an artificial person', L: 'a local authority' };
export const EXPECTED_PAN: Record<VendorType, string> = { sole: 'P', partnership: 'F', private: 'C' };

export const FOREIGN_TAX: Record<Exclude<Country, 'IN'>, { name: string; test: RegExp }> = {
  GB: { name: 'UK VAT number', test: /^(GB)?[0-9]{9}([0-9]{3})?$/ },
  US: { name: 'US EIN', test: /^[0-9]{9}$/ },
  AE: { name: 'UAE tax registration number', test: /^[0-9]{15}$/ },
  SG: { name: 'Singapore UEN', test: /^([0-9]{8,9}[A-Z]|[TSR][0-9]{2}[A-Z]{2}[0-9]{4}[A-Z])$/ },
};

/** Corporate Identification Number: listing, industry, state, year, company type, registration number. The format only: it is not looked up. */
export const CIN = /^[LU]\d{5}[A-Z]{2}(19|20)\d{2}[A-Z]{3}\d{6}$/;
export const validCin = (s?: string) => CIN.test(clean(s)) && Number(clean(s).slice(8, 12)) <= new Date().getFullYear();

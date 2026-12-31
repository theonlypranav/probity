/**
 * A practice register. It stands in for the government's GST lookup and holds only this demo's made-up vendors.
 * To go live, replace gstRecord with a call to a real GST service. The rules in engine.ts stay the same.
 */
import records from '@/data/register.json';
import { clean } from './ids';
export interface GstRecord { legalName: string; status: 'Active' | 'Cancelled'; cancelledOn?: string }
export type Register = Record<string, GstRecord>;
export const gstRecord = (gst: string, register: Register = records as Register): GstRecord | undefined => register[clean(gst)];

/** The first four letters of an IFSC are the bank. This finds a bank that does not exist. It does not look up the branch. */
const BANKS = new Set('TEST SBIN HDFC ICIC UTIB KKBK PUNB BARB CNRB UBIN IDIB IOBA UCBA BKID CBIN MAHB PSIB YESB INDB IDFB FDRL SIBL KVBL CIUB TMBL DCBL RATN KARB CSBK DLXB JAKA NKGS SRCB SVCB COSB BDBL AUBL ESFB USFB UJVN JSFB ESMF NSPB FINO AIRP PYTM IPOS JIOP HSBC CITI SCBL DBSS DEUT BOFA BNPA BARC CHAS IBKL ORBC ANDB CORP SYNB ALLA VIJB ABHY APGB APBL KCCB GSCB MSCI TNSC SURY UTKS UTKB CLBL SHIV UNBA NESF'.split(' '));
export const knownBank = (ifsc: string) => BANKS.has(clean(ifsc).slice(0, 4));

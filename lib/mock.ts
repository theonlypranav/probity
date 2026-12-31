import { BASE } from './api';
/** The made-up vendors behind "Fill mock info". Each folder in public/packs holds a form and its documents. A company also has a certificate of incorporation. */
export const MOCKS = [
  { key: '1-clean-vendor', name: 'Green Valley Organics', hint: 'everything matches', company: true },
  { key: '2-trade-name', name: 'Studio Marigold', hint: 'trade name differs from legal name' },
  { key: '3-personal-account', name: 'Deshmukh Electricals', hint: 'personal bank account' },
  { key: '4-account-in-another-name', name: 'Pillai Stationery', hint: "account in someone else's name" },
  { key: '5-wrong-document', name: 'Coastal Marine Tools', hint: 'wrong document sent' },
  { key: '6-shared-bank-account', name: 'Trident Print Services', hint: 'shares a bank account' },
  { key: '7-hidden-instruction', name: 'Maple Office Supplies', hint: 'hidden instruction in the cheque', company: true },
  { key: '8-gst-cancelled', name: 'Silverline Traders', hint: 'cancelled GST registration' },
  { key: '9-gst-other-state', name: 'Konkan Spice Works', hint: 'GST number from another state' },
];
/** Demo shortcuts on the vendor's page: the correction each made-up vendor would send. */
export const MOCK_FIX: Record<string, { key: string; bank?: string; gst?: string; form?: Record<string, string> }> = {
  'Coastal Marine Tools': { key: '5-wrong-document', bank: 'corrected-cheque' },
  'Konkan Spice Works': { key: '9-gst-other-state', gst: 'corrected-gst-certificate', form: { taxId: '27AAZFK4418N1ZG' } },
};
export async function mockFile(key: string, name: string): Promise<File> {
  const r = await fetch(`${BASE}/packs/${key}/${name}.pdf`);
  if (!r.ok) throw new Error('The mock documents could not be loaded. Try again.');
  return new File([await r.blob()], `${name}.pdf`, { type: 'application/pdf' });
}

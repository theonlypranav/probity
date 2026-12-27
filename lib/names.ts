const HONORIFIC = new Set(['mr', 'mrs', 'ms', 'shri', 'sri', 'smt', 'dr', 'm/s', 'messrs']);

function parts(raw = '') {
  let s = ` ${raw.toLowerCase()} `
    .replace(/m\/s\.?/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[.,'’()\-_/]/g, ' ')
    .replace(/\s+/g, ' ');
  let form = '';
  const take = (re: RegExp, f: string) => { if (re.test(s)) { form = f; s = s.replace(re, ' '); } };
  take(/ (private|pvt|p) (limited|ltd) /, 'pvt');
  if (!form) take(/ (llp|limited liability partnership) /, 'llp');
  if (!form) take(/ (limited|ltd) /, 'ltd');
  const words = s.trim().split(/\s+/).filter((w) => w && !HONORIFIC.has(w));
  return { form, words };
}

/**
 * Two names are the same when only spacing, case, punctuation, titles or a
 * missing legal ending differ. "Pvt Ltd" and "LLP" are different businesses.
 */
export function sameName(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const x = parts(a), y = parts(b);
  if (!x.words.length || !y.words.length) return false;
  if (x.form && y.form && x.form !== y.form) return false;
  return x.words.join('') === y.words.join('');
}

/** People's names may also be written surname first. */
export function samePerson(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const s = (n: string) => parts(n).words.slice().sort().join(' ');
  return sameName(a, b) || (s(a) !== '' && s(a) === s(b));
}

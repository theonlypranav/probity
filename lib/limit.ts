/** A simple brake on the public AI routes, per visitor and per server copy. Set a spending limit on the key as well. */
const seen = new Map<string, number[]>();
export function tooMany(req: Request, max = 40, ms = 60_000): boolean {
  const who = (req.headers.get('x-forwarded-for') || 'local').split(',')[0], now = Date.now(), t = (seen.get(who) || []).filter((x) => now - x < ms);
  t.push(now); seen.set(who, t); if (seen.size > 5000) seen.clear();
  return t.length > max;
}

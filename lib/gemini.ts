/** A thin Gemini client. The key stays on the server. */
export const hasGemini = () => !!process.env.GEMINI_API_KEY;
/** The first model is used. The others are tried if it is busy, over its limit or retired. */
const MODELS = () => [...new Set([process.env.GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'].filter(Boolean))] as string[];

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

export async function geminiJson<T>(parts: Part[], schema: unknown): Promise<T> {
  let last: unknown;
  for (const model of MODELS()) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', responseSchema: schema } }),
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
      const j = await res.json();
      return JSON.parse(j.candidates?.[0]?.content?.parts?.map((p: { text?: string; thought?: boolean }) => (p.thought ? '' : p.text || '')).join('') || '') as T;
    } catch (e) { last = e; console.error(model, (e as Error).message); }
  }
  throw last;
}

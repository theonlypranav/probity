/** A thin Gemini client. The key stays on the server. */
export const hasGemini = () => !!process.env.GEMINI_API_KEY;
const MODEL = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash';

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

export async function geminiJson<T>(parts: Part[], schema: unknown): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema } }),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
      const j = await res.json();
      return JSON.parse(j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '') as T;
    } catch (e) { last = e; }
  }
  throw last;
}

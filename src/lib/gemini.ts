// Minimal Gemini (Google AI) client for AI Insights: one JSON answer per call.
// Needs GEMINI_API_KEY on Vercel; GEMINI_MODEL optional (same model as the WhatsApp bot by default).

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

export function geminiConfigured() {
  return !!process.env.GEMINI_API_KEY;
}

export async function geminiJSON<T>({
  system,
  prompt,
  maxTokens = 1200,
}: {
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY مش متضاف في إعدادات Vercel للـ CRM.");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: maxTokens },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${body?.error?.message ?? "request failed"}`);
  }
  const text: string =
    body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error(`Gemini returned no answer (${body?.candidates?.[0]?.finishReason ?? "empty"}).`);
  const match = text.match(/[[{][\s\S]*[\]}]/);
  return JSON.parse(match ? match[0] : text) as T;
}

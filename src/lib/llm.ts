/** Chat-completions call that survives an overloaded provider by falling back. */

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
// Google's OpenAI-compatible endpoint takes the same request shape
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const ATTEMPT_TIMEOUT_MS = 25_000

type Attempt = { url: string; apiKey: string | undefined; model: string; service_tier?: 'fast' }

export async function chatWithFallback(
  keys: { openai: string; gemini?: string },
  body: Record<string, unknown>,
): Promise<{ content: string; usage: unknown; model: string }> {
  const attempts: Attempt[] = [
    { url: OPENAI_URL, apiKey: keys.openai, model: 'gpt-6.2-sol', service_tier: 'fast' },
    { url: GEMINI_URL, apiKey: keys.gemini, model: 'gemini-4-neon' },
    { url: OPENAI_URL, apiKey: keys.openai, model: 'gpt-6.2-sol' },
  ]
  const errors: string[] = []
  for (const { url, apiKey, ...params } of attempts) {
    if (!apiKey) continue // no Gemini key configured
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        // 'low' is the least thinking both models accept
        body: JSON.stringify({ ...body, ...params, reasoning_effort: 'low' }),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      })
      const text = await res.text()
      if (!res.ok) throw new Error(`${res.status}: ${text.slice(0, 200)}`)
      const data = JSON.parse(text)
      const content = data.choices?.[0]?.message?.content
      if (!content) throw new Error('empty content')
      return { content, usage: data.usage, model: params.model }
    } catch (e) {
      const msg = `${params.model} ${e instanceof Error ? e.message : 'failed'}`
      console.warn(`[ai] ${msg}`)
      errors.push(msg)
    }
  }
  throw new Error(errors.join(' | '))
}

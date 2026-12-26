/** Chat-completions call that survives an overloaded model by falling back. */

type Attempt = { model: string; service_tier?: 'fast'; reasoning_effort: 'low' }

// Fast Sol first, then Sol on standard capacity, then the older model.
const ATTEMPTS: Attempt[] = [
  { model: 'gpt-6.2-sol', service_tier: 'fast', reasoning_effort: 'low' },
  { model: 'gpt-6.2-sol', reasoning_effort: 'low' },
  { model: 'gpt-5.4', reasoning_effort: 'low' },
]
const ATTEMPT_TIMEOUT_MS = 25_000

export async function chatWithFallback(
  apiKey: string,
  body: Record<string, unknown>,
): Promise<{ data: any; attempt: Attempt }> {
  let lastError = new Error('openai: no attempts made')
  for (const attempt of ATTEMPTS) {
    let res: Response
    let text: string
    try {
      res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...body, ...attempt }),
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      })
      text = await res.text()
    } catch (e) {
      // timeout or dropped connection
      lastError = new Error(`openai ${attempt.model}: ${e instanceof Error ? e.message : 'network error'}`)
      continue
    }
    if (res.ok) return { data: JSON.parse(text), attempt }
    lastError = new Error(`openai ${res.status}: ${text.slice(0, 200)}`)
    // a bad request or bad key won't be fixed by trying again
    if (res.status !== 429 && res.status < 500) break
  }
  throw lastError
}

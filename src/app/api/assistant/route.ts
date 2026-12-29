import { MAX_CONTEXT, MAX_MESSAGE, MAX_MESSAGES, SYSTEM_PROMPT } from '@/lib/assistant'
import { fail, passcodeError } from '@/lib/server/auth'
import { allow } from '@/lib/server/rateLimit'

const MAX_BODY = MAX_CONTEXT + MAX_MESSAGES * (MAX_MESSAGE + 50) + 1000
const DEFAULT_MODEL = 'claude-haiku-5-5'
const HOUR = 3_600_000
// Each answer costs money on your account; this stops a loop or a leaked passcode from running up a bill.
const limit = () => Math.max(1, Number(process.env.ASSISTANT_HOURLY_LIMIT) || 30)

const configured = () => !!process.env.ANTHROPIC_API_KEY

/** `{enabled}`: whether this server has a key, so the page can say how to set it up. Needs the passcode like everything else. */
export async function GET(req: Request) {
  const denied = passcodeError(req)
  return denied ?? Response.json({ enabled: configured() })
}

/**
 * `{context, messages:[{role, content}]}` -> `{reply}`. The server adds the key and the instructions; the browser never sees the key.
 * Only the context string the person approved is forwarded; nothing is stored here.
 */
export async function POST(req: Request) {
  const denied = passcodeError(req)
  if (denied) return denied
  if (!configured()) return fail(503, 'The assistant is not set up on the server.')
  if (!allow('assistant', limit(), HOUR)) return fail(429, 'That is a lot of questions in an hour. Try again a little later.')

  const raw = await req.text()
  if (raw.length > MAX_BODY) return fail(413, 'That is too much to send at once.')
  let body: { context?: unknown; messages?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return fail(400, 'Invalid request.')
  }
  const { context, messages } = body
  const valid =
    typeof context === 'string' &&
    context.length <= MAX_CONTEXT &&
    Array.isArray(messages) &&
    messages.length >= 1 &&
    messages.length <= MAX_MESSAGES &&
    messages.every((m, i) => m && (m.role === (i % 2 === 0 ? 'user' : 'assistant')) && typeof m.content === 'string' && m.content.trim() && m.content.length <= MAX_MESSAGE) &&
    messages[messages.length - 1].role === 'user'
  if (!valid) return fail(400, 'Invalid request.')

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ASSISTANT_MODEL || DEFAULT_MODEL,
        max_tokens: 800,
        system: `${SYSTEM_PROMPT}\n\nThe user's plan:\n${context}`,
        messages: (messages as { role: string; content: string }[]).map(({ role, content }) => ({ role, content })),
      }),
      signal: AbortSignal.timeout(25_000),
    })
    if (!res.ok) {
      // The provider's message can mention the account or key, so it stays in the server log.
      console.error('Assistant request failed', res.status, (await res.text()).slice(0, 300))
      return fail(502, 'The assistant could not answer right now.')
    }
    const data = (await res.json()) as { content?: { type: string; text?: string }[] }
    const reply = data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim()
    return reply ? Response.json({ reply }) : fail(502, 'The assistant could not answer right now.')
  } catch (e) {
    console.error('Assistant request failed', e)
    return fail(502, 'The assistant could not answer right now.')
  }
}

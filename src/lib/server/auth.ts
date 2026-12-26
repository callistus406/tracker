import { createHash, timingSafeEqual } from 'node:crypto'

const MIN_SECRET = 12

export const fail = (status: number, error: string) => Response.json({ error }, { status })

const digest = (s: string) => createHash('sha256').update(s).digest()

/** Constant-time comparison, so response time does not reveal how much of a secret matched. */
function matches(sent: string, secret: string) {
  return timingSafeEqual(digest(sent), digest(secret))
}

const bearer = (req: Request) => req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''

/** null when the request carries the right passcode; otherwise the error response to return. */
export function passcodeError(req: Request): Response | null {
  const passcode = process.env.APP_PASSCODE
  if (!passcode || passcode.length < MIN_SECRET) {
    console.error(`APP_PASSCODE must be set to at least ${MIN_SECRET} characters`)
    return fail(503, 'Sync is not set up on the server.')
  }
  // The app sends the passcode URL-encoded so any characters survive the header.
  return matches(bearer(req), encodeURIComponent(passcode)) ? null : fail(401, 'Wrong passcode.')
}

/** Same check for the scheduler that triggers push sending (`CRON_SECRET`). */
export function cronError(req: Request): Response | null {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < MIN_SECRET) {
    console.error(`CRON_SECRET must be set to at least ${MIN_SECRET} characters`)
    return fail(503, 'Push sending is not set up on the server.')
  }
  return matches(bearer(req), secret) ? null : fail(401, 'Not allowed.')
}

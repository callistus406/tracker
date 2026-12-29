import { createHash, randomBytes } from 'node:crypto'

/** The secret in a share link. 192 random bits: not guessable, and never stored as is. */
export const newToken = () => randomBytes(24).toString('base64url')
/** What the database keeps in place of the token, so a leaked database does not leak working links. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
/** A short public handle for managing a share (list, stop). It cannot open the link. */
export const newShareId = () => randomBytes(9).toString('base64url')

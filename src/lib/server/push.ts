import { sendNotification, setVapidDetails } from 'web-push'

/** The VAPID public key, or null when push is not configured on this server. */
export function publicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT ? process.env.VAPID_PUBLIC_KEY : null
}

let ready = false
export function sender() {
  if (!ready) {
    setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!)
    ready = true
  }
  return { sendNotification }
}

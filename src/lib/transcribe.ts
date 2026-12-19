// Shared by the browser recorder and the /api/transcribe route.

/** About two minutes of compressed speech; anything bigger is not a voice command. */
export const MAX_AUDIO_BYTES = 2_000_000
/** Recording stops by itself after this long, so a forgotten tap cannot run up a bill. */
export const MAX_RECORD_MS = 60_000
export const DEFAULT_TRANSCRIBE_MODEL = 'gpt-transcribe'

const EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/flac': 'flac',
}

/** The file extension for an audio content type (parameters like `;codecs=opus` ignored), or null if it is not one we accept. */
export const audioExt = (contentType: string | null): string | null => EXTENSIONS[(contentType ?? '').split(';')[0].trim().toLowerCase()] ?? null

/** `en-GB` → `en`. Null for anything that is not a language tag, so a bad value is dropped rather than forwarded. */
export const baseLanguage = (tag: string | null): string | null => (tag && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(tag) ? tag.split('-')[0].toLowerCase() : null)

/** The form field that tells the provider what language to expect. The newer model takes a list; older ones take one. */
export function languageField(model: string, tag: string | null): [string, string] | null {
  const lang = baseLanguage(tag)
  if (!lang) return null
  return [model.startsWith('gpt-transcribe') ? 'languages[]' : 'language', lang]
}

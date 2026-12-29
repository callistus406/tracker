// Settings for moving planned weekly targets onto their days by themselves.
const ON_KEY = 'tt-auto-place'
const DECLINED_KEY = 'tt-auto-place-declined'
const MAX_DECLINED = 500

/** On unless the user turned it off. */
export const loadAutoPlace = (): boolean => {
  try {
    return localStorage.getItem(ON_KEY) !== '0'
  } catch {
    return true
  }
}
export const saveAutoPlace = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(ON_KEY)
    else localStorage.setItem(ON_KEY, '0')
  } catch {}
}

/** Weekly targets the user put back with Undo; automatic moving leaves these where they are. */
export const loadDeclined = (): Set<string> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(DECLINED_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}
export const addDeclined = (ids: string[]) => {
  try {
    localStorage.setItem(DECLINED_KEY, JSON.stringify([...new Set([...loadDeclined(), ...ids])].slice(-MAX_DECLINED)))
  } catch {}
}

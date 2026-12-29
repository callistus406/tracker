// Per-device choices about the home screen: which optional cards show, and whether the welcome card was closed.

export type DashCard = 'briefing' | 'level' | 'focus' | 'spending' | 'mood' | 'intention' | 'onthisday' | 'learn'

export const DASH_CARDS: { id: DashCard; label: string }[] = [
  { id: 'briefing', label: 'Briefing' },
  { id: 'focus', label: 'Your focus for today' },
  { id: 'level', label: 'Level and streak' },
  { id: 'spending', label: 'Spending this month' },
  { id: 'learn', label: 'Phrase of the day' },
  { id: 'mood', label: 'Mood check-in' },
  { id: 'intention', label: 'Weekly intention' },
  { id: 'onthisday', label: 'On this day' },
]

const HIDDEN_KEY = 'tt-dashboard-hidden'
const WELCOME_KEY = 'tt-welcome-done'
const IDS = new Set<string>(DASH_CARDS.map((c) => c.id))

export function loadHidden(): DashCard[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    // Ignore ids from older or hand-edited values, so a bad entry can't hide the wrong card.
    return Array.isArray(raw) ? raw.filter((x): x is DashCard => typeof x === 'string' && IDS.has(x)) : []
  } catch {
    return []
  }
}

export function saveHidden(hidden: DashCard[]) {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(hidden))
  } catch {}
}

export const welcomeDone = () => {
  try {
    return localStorage.getItem(WELCOME_KEY) === '1'
  } catch {
    return true
  }
}

export function finishWelcome() {
  try {
    localStorage.setItem(WELCOME_KEY, '1')
  } catch {}
}

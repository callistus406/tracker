// Where the Learn role and progress live: one synced `learn` mark (so they follow you between devices and
// are in backups). Older versions kept them in two localStorage keys; those are read until the first save moves them.
import { api, snapshot } from './api'
import { LEARN_KEY, parseLearn, type LearnState, type Progress } from './learn'
import { isRole, type Role } from './vocab'

const LEGACY_ROLE = 'tt-learn-role'
const LEGACY_PROGRESS = 'tt-learn-progress'

export function loadLearn(): LearnState {
  const mark = snapshot().marks.find((m) => m.type === 'learn' && m.key === LEARN_KEY)
  if (mark) return parseLearn(mark.text)
  try {
    const role = localStorage.getItem(LEGACY_ROLE)
    return parseLearn(JSON.stringify({ role: isRole(role) ? role : undefined, progress: JSON.parse(localStorage.getItem(LEGACY_PROGRESS) ?? '{}') }))
  } catch {
    return { role: null, progress: {} }
  }
}

function save(state: LearnState) {
  api.marks
    .setLearn(state)
    .then(() => {
      // Moved into the synced record; the old copies would only go stale.
      localStorage.removeItem(LEGACY_ROLE)
      localStorage.removeItem(LEGACY_PROGRESS)
    })
    .catch(() => {})
}

export const loadRole = (): Role | null => loadLearn().role
export const loadProgress = (): Progress => loadLearn().progress
export const saveRole = (role: Role) => save({ ...loadLearn(), role })
export const saveProgress = (progress: Progress) => save({ ...loadLearn(), progress })

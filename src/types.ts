export type Status = 'not_started' | 'in_progress' | 'completed'

export interface Subtask {
  id: string
  title: string
  done: boolean
}

/** A reference for a target, e.g. a paper or article. Only http(s) addresses are kept. */
export interface Link {
  url: string
  /** Optional label; the site name is shown when it is missing. */
  title?: string
}

export interface Target {
  _id: string
  title: string
  description: string
  status: Status
  /** Lower-case labels without "#". */
  tags?: string[]
  subtasks?: Subtask[]
  links?: Link[]
  /** The day/week it was moved from, shown as a hint on the item. */
  movedFrom?: string
  /** Minutes spent in focus sessions on it. */
  focusMin?: number
  /** Planned time for it, in minutes (1–1440). Starting its timer counts down this long. */
  durationMin?: number
  /** Manual position within its day/week; unset means "by creation time". */
  order?: number
  /** When still open after its day (daily) or week (weekly), moves itself to today / this week. */
  carry?: boolean
  createdAt: string
  updatedAt: string
}
export interface DailyTarget extends Target {
  date: string
  /** Optional reminder time, "HH:MM" (24h, local). */
  remindAt?: string
  /** Weekly target (id) this one contributes to. */
  goalId?: string
  /** Set when a recurring rule created it. */
  ruleId?: string
}
export interface WeeklyTarget extends Target {
  weekStartDate: string
  weekEndDate: string
}

export interface Summary {
  key: string
  total: number
  completed: number
  inProgress: number
  remaining: number
  percent: number
}

export const STATUS_LABEL: Record<Status, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
}
export const STATUSES = Object.keys(STATUS_LABEL) as Status[]

export const CATEGORIES = [
  { id: 'food', label: 'Food' },
  { id: 'transport', label: 'Transport' },
  { id: 'bills', label: 'Bills' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'health', label: 'Health' },
  { id: 'fun', label: 'Fun' },
  { id: 'other', label: 'Other' },
] as const
export type Category = (typeof CATEGORIES)[number]['id']
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<Category, string>

export interface Expense {
  _id: string
  /** In major currency units (e.g. dollars), at most 2 decimals. */
  amount: number
  category: Category
  note: string
  /** YYYY-MM-DD, local time. */
  date: string
  /** Set when a recurring rule created it. */
  ruleId?: string
  createdAt: string
  updatedAt: string
}

export type RepeatFreq = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'
export interface Repeat {
  freq: RepeatFreq
  /** weekly: 0 (Sunday) – 6; monthly: 1–31 (short months use their last day). */
  day?: number
  /** yearly: 1–12, with `day` the day of that month (29 Feb falls on 28 Feb in other years). */
  month?: number
}
export const FREQ_LABEL: Record<RepeatFreq, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
}

/** A recurring daily target or expense. Its instances get the id `ruleId:date`. */
export interface Rule {
  _id: string
  what: 'target' | 'expense'
  /** Target title, or the note of an expense. */
  title: string
  description: string
  tags?: string[]
  /** Targets only. */
  remindAt?: string
  /** Targets only: planned minutes, copied onto each target it creates. */
  durationMin?: number
  /** Targets only: reference links, copied onto each target it creates. */
  links?: Link[]
  /** Expenses; also on a bill (a target rule), where it is what marking the bill paid logs. */
  amount?: number
  category?: Category
  repeat: Repeat
  startDate: string
  endDate?: string
  createdAt: string
  updatedAt: string
}

export interface TemplateItem {
  title: string
  description: string
  tags?: string[]
  remindAt?: string
  durationMin?: number
  links?: Link[]
}
/** One payment towards a debt. */
export interface Payment {
  id: string
  amount: number
  /** YYYY-MM-DD, when it was received. */
  date: string
}
/** Money between the user and one other person. By default they owe the user; with `owing` the user owes them. What is left is `amount` minus the payments. */
export interface Debt {
  _id: string
  person: string
  /** Originally owed, in major currency units, at most 2 decimals. */
  amount: number
  note: string
  /** True when the user owes the person, rather than the other way round. */
  owing?: boolean
  /** YYYY-MM-DD, when it was lent or borrowed. */
  date: string
  /** YYYY-MM-DD, when it should be paid back. */
  due?: string
  payments?: Payment[]
  createdAt: string
  updatedAt: string
}
/** A reusable list of daily targets. */
export interface Template {
  _id: string
  name: string
  items: TemplateItem[]
  createdAt: string
  updatedAt: string
}

export type MarkType = 'rest' | 'mood' | 'intention' | 'journal' | 'learn'
/**
 * A small per-day or per-week note. The id is `type:key`, so there is at most one of each:
 * `rest:<date>` (a day that does not break the streak), `mood:<date>` (value 1–5) and
 * `intention:<Monday>` (text for the week) and `journal:<date>` (a longer note for the day). `learn:2000-01-01` is the single record holding the
 * Learn role and card progress as JSON text, so they sync and back up like everything else.
 */
export interface Mark {
  _id: string
  type: MarkType
  /** YYYY-MM-DD; the Monday for an intention. */
  key: string
  value?: number
  text?: string
  createdAt: string
  updatedAt: string
}
export const MOODS = [
  { value: 1, emoji: '😞', label: 'Rough' },
  { value: 2, emoji: '🙁', label: 'Low' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
] as const

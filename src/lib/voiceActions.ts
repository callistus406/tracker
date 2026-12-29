// Carries out a parsed voice command and says what happened, with a way to take it back.
import { api, snapshot } from './api'
import { SOMEDAY } from './dates'
import { INBOX_TAG } from './life'
import { matchTarget, type Command } from './voiceCommands'
import { money, loadSpend } from './spend'
import { CATEGORY_LABEL } from '@/types'

export interface Outcome {
  message: string
  undo?: () => Promise<void>
}

const when = (date: string, today: string, time?: string) =>
  `${date === today ? 'today' : date}${time ? ` ${time}` : ''}`

export async function runCommand(cmd: Command, today: string): Promise<Outcome> {
  switch (cmd.kind) {
    case 'empty':
      throw new Error('Did not catch that. Try “add task call mum tomorrow at 5”.')

    case 'task': {
      const q = cmd.quick
      const date = q.date ?? today
      const t = await api.daily.create(date, {
        title: q.title.slice(0, 200),
        description: '',
        ...(q.tags.length && { tags: q.tags }),
        ...(q.remindAt && { remindAt: q.remindAt }),
        ...(q.durationMin && { durationMin: q.durationMin }),
        ...(q.links && { links: q.links }),
      })
      return { message: `Added “${t.title}” · ${when(date, today, q.remindAt)}`, undo: () => api.daily.remove(t._id) }
    }

    case 'note': {
      const before = snapshot().marks.find((m) => m.type === 'journal' && m.key === today)?.text ?? ''
      await api.marks.setJournal(today, before ? `${before}\n${cmd.text}` : cmd.text)
      return { message: 'Added to today’s journal', undo: () => api.marks.setJournal(today, before) }
    }

    case 'inbox': {
      const t = await api.daily.create(SOMEDAY, {
        title: cmd.text.slice(0, 200),
        description: cmd.text.length > 200 ? cmd.text.slice(0, 2000) : '',
        tags: [INBOX_TAG],
      })
      return { message: 'Saved to your inbox', undo: () => api.daily.remove(t._id) }
    }

    case 'expense': {
      const e = await api.expenses.create({ amount: cmd.amount, category: cmd.category, note: cmd.note, date: today })
      const what = cmd.note ? ` on ${cmd.note}` : ''
      return {
        message: `Logged ${money(e.amount, loadSpend().currency)}${what} · ${CATEGORY_LABEL[e.category]}`,
        undo: () => api.expenses.remove(e._id),
      }
    }

    case 'done': {
      const open = snapshot().daily.filter((t) => t.date === today && t.status !== 'completed' && !t.tags?.includes(INBOX_TAG))
      const hit = matchTarget(cmd.query, open.map((t) => ({ id: t._id, title: t.title })))
      if (!hit) throw new Error(`No open target today matches “${cmd.query}”.`)
      if ('ambiguous' in hit) throw new Error(`Which one: ${hit.ambiguous.join(', ')}? Say more of the name.`)
      const target = open.find((t) => t._id === hit.id)!
      const previous = target.status
      await api.daily.update(hit.id, { status: 'completed' })
      return { message: `Marked “${target.title}” done`, undo: async () => void (await api.daily.update(hit.id, { status: previous })) }
    }
  }
}

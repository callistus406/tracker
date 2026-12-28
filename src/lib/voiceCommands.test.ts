import { describe, expect, it } from 'vitest'
import { describeCommand, matchTarget, parseCommand } from './voiceCommands'

const TODAY = '2026-12-29'
const kind = (s: string) => parseCommand(s, TODAY).kind

describe('parseCommand', () => {
  it('adds tasks, reading the day, time, tags and length', () => {
    const c = parseCommand('Add task call mum tomorrow at 5pm for 30 minutes hashtag family'.replace('hashtag family', '#family'), TODAY)
    expect(c).toMatchObject({ kind: 'task', quick: { title: 'call mum', date: '2026-12-30', remindAt: '17:00', durationMin: 30, tags: ['family'] } })
  })
  it('treats "remind me to", "add X to my list" and plain sentences as tasks', () => {
    expect(parseCommand('remind me to pay rent on friday', TODAY)).toMatchObject({ kind: 'task', quick: { title: 'pay rent' } })
    expect(parseCommand('add buy milk to my list', TODAY)).toMatchObject({ kind: 'task', quick: { title: 'buy milk' } })
    expect(parseCommand('book the dentist', TODAY)).toMatchObject({ kind: 'task', quick: { title: 'book the dentist' } })
    expect(parseCommand('okay please add a new task water the plants', TODAY)).toMatchObject({ quick: { title: 'water the plants' } })
  })
  it('logs expenses with a guessed category', () => {
    expect(parseCommand('spent 20 on lunch', TODAY)).toEqual({ kind: 'expense', amount: 20, note: 'lunch', category: 'food' })
    expect(parseCommand('I paid $1,250.50 for rent', TODAY)).toMatchObject({ kind: 'expense', amount: 1250.5, category: 'bills' })
    expect(parseCommand('spent 8 dollars on a taxi', TODAY)).toMatchObject({ amount: 8, category: 'transport' })
  })
  it('does not treat other uses of "spent" as an expense', () => {
    expect(kind('spent time with family')).toBe('task')
  })
  it('records notes and inbox items', () => {
    expect(parseCommand('note that the client prefers email', TODAY)).toEqual({ kind: 'note', text: 'the client prefers email' })
    expect(parseCommand('dear diary today went well', TODAY)).toEqual({ kind: 'note', text: 'today went well' })
    expect(parseCommand('save idea for a podcast', TODAY)).toEqual({ kind: 'inbox', text: 'idea for a podcast' })
    expect(parseCommand('add to my inbox read the new report', TODAY)).toEqual({ kind: 'inbox', text: 'read the new report' })
  })
  it('marks things done', () => {
    expect(parseCommand('mark gym as done', TODAY)).toEqual({ kind: 'done', query: 'gym' })
    expect(parseCommand('I finished the report', TODAY)).toEqual({ kind: 'done', query: 'the report' })
  })
  it('asks for more when there is nothing after the command', () => {
    expect(kind('add task')).toBe('empty')
    expect(kind('')).toBe('empty')
    expect(kind('note')).toBe('empty')
  })
})

describe('matchTarget', () => {
  const list = [
    { id: 'a', title: 'Gym session' },
    { id: 'b', title: 'Write the weekly report' },
    { id: 'c', title: 'Report expenses' },
  ]
  it('finds a single match by any words of the title', () => {
    expect(matchTarget('gym', list)).toEqual({ id: 'a' })
    expect(matchTarget('the weekly report', list)).toEqual({ id: 'b' })
  })
  it('says when more than one fits, and when none does', () => {
    expect(matchTarget('report', list)).toEqual({ ambiguous: ['Write the weekly report', 'Report expenses'] })
    expect(matchTarget('dentist', list)).toBeNull()
    expect(matchTarget('the', list)).toBeNull()
  })
})

describe('describeCommand', () => {
  const say = (s: string) => describeCommand(parseCommand(s, TODAY), TODAY, (n) => `$${n}`)
  it('states what will happen, so a misheard word is caught before it runs', () => {
    expect(say('add task call mum tomorrow at 5pm for 30 minutes')).toBe('Add target “call mum” · 2026-12-30 · 17:00 · 30 min')
    expect(say('buy milk')).toBe('Add target “buy milk” · today')
    expect(say('spent 20 on lunch')).toBe('Log $20 on lunch · Food')
    expect(say('note the demo went well')).toBe('Add to today’s journal: “the demo went well”')
    expect(say('mark gym as done')).toBe('Mark “gym” done')
    expect(say('add task')).toBe('Nothing to do yet.')
  })
})


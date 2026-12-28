import { describe, expect, it } from 'vitest'
import { parseIcs } from './ics'

const cal = (...events: string[]) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.map((e) => `BEGIN:VEVENT\r\n${e}\r\nEND:VEVENT`).join('\r\n')}\r\nEND:VCALENDAR\r\n`

describe('parseIcs', () => {
  it('reads a timed event with a length, a description and a link', () => {
    const r = parseIcs(cal('SUMMARY:Team sync\\, weekly\r\nDTSTART:20261230T093000\r\nDTEND:20261230T103000\r\nDESCRIPTION:Agenda\\nitems\r\nLOCATION:Room 4\r\nURL:https://meet.example.com/x'), '2026-12-28')
    expect(r.events).toEqual([{ title: 'Team sync, weekly', date: '2026-12-30', time: '09:30', durationMin: 60, description: 'Agenda\nitems\nWhere: Room 4', url: 'https://meet.example.com/x' }])
  })
  it('reads all-day events, durations, folded lines and UTC times', () => {
    const r = parseIcs(cal('SUMMARY:Holiday\r\nDTSTART;VALUE=DATE:20270101', 'SUMMARY:Call\r\nDTSTART:20261229T100000\r\nDURATION:PT45M', 'SUMMARY:A very long\r\n  title that is folded\r\nDTSTART:20261231T120000'), '2026-12-28')
    expect(r.events.map((e) => [e.title, e.date, e.time, e.durationMin])).toEqual([
      ['Call', '2026-12-29', '10:00', 45],
      ['A very long title that is folded', '2026-12-31', '12:00', undefined],
      ['Holiday', '2027-01-01', undefined, undefined],
    ])
    const utc = parseIcs(cal('SUMMARY:Z\r\nDTSTART:20261230T120000Z'), '2026-12-28').events[0]
    const local = new Date(Date.UTC(2026, 11, 30, 12))
    expect(utc.time).toBe(`${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`)
  })
  it('skips past, cancelled and untitled events', () => {
    const r = parseIcs(cal('SUMMARY:Old\r\nDTSTART:20200101T090000', 'SUMMARY:Gone\r\nSTATUS:CANCELLED\r\nDTSTART:20261230T090000', 'DTSTART:20261230T090000', 'SUMMARY:Kept\r\nDTSTART:20261230T090000'), '2026-12-28')
    expect(r.events.map((e) => e.title)).toEqual(['Kept'])
    expect(r.notes.join(' ')).toMatch(/1 cancelled event was skipped/)
  })
  it('ignores unsafe links and refuses things that are not calendars', () => {
    expect(parseIcs(cal('SUMMARY:x\r\nDTSTART:20261230T090000\r\nURL:javascript:alert(1)'), '2026-12-28').events[0].url).toBeUndefined()
    expect(() => parseIcs('hello', '2026-12-28')).toThrow(/not a calendar/)
  })
})

describe('repeating events', () => {
  const dates = (ev: string, from = '2026-12-28') => parseIcs(cal(ev), from).events.map((e) => `${e.date}${e.time ? ' ' + e.time : ''}`)
  it('expands daily and weekly repeats with an interval, a count and weekdays', () => {
    expect(dates('SUMMARY:A\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=DAILY;COUNT=3')).toEqual(['2026-12-28 09:00', '2026-12-29 09:00', '2026-12-30 09:00'])
    expect(dates('SUMMARY:B\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3')).toEqual(['2026-12-28 09:00', '2027-01-11 09:00', '2027-01-25 09:00'])
    expect(dates('SUMMARY:C\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=5')).toEqual(['2026-12-28 09:00', '2026-12-30 09:00', '2027-01-01 09:00', '2027-01-04 09:00', '2027-01-06 09:00'])
  })
  it('counts occurrences from the start of the series, and skips the ones before today', () => {
    // Series began 20 Dec, 5 in all: 20, 21, 22, 23, 24 are over, so nothing is left.
    expect(dates('SUMMARY:D\r\nDTSTART:20261220T090000\r\nRRULE:FREQ=DAILY;COUNT=5')).toEqual([])
    // Began 26 Dec with 5: 26, 27 are past; 28, 29, 30 remain.
    expect(dates('SUMMARY:E\r\nDTSTART:20261226T090000\r\nRRULE:FREQ=DAILY;COUNT=5')).toEqual(['2026-12-28 09:00', '2026-12-29 09:00', '2026-12-30 09:00'])
  })
  it('honours UNTIL and EXDATE, and expands monthly and yearly repeats', () => {
    expect(dates('SUMMARY:F\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=DAILY;UNTIL=20261231T000000\r\nEXDATE:20261229T090000')).toEqual(['2026-12-28 09:00', '2026-12-30 09:00', '2026-12-31 09:00'])
    expect(dates('SUMMARY:G\r\nDTSTART:20261230T090000\r\nRRULE:FREQ=MONTHLY;COUNT=3')).toEqual(['2026-12-30 09:00', '2027-01-30 09:00', '2027-03-30 09:00'])
    expect(dates('SUMMARY:H\r\nDTSTART;VALUE=DATE:20260105\r\nRRULE:FREQ=YEARLY', '2026-12-28')).toEqual(['2027-01-05', '2028-01-05'])
  })
  it('stops at the horizon and keeps only the first date of patterns it cannot expand, saying so', () => {
    const daily = parseIcs(cal('SUMMARY:I\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=DAILY'), '2026-12-28').events
    expect(daily.length).toBe(300)
    const odd = parseIcs(cal('SUMMARY:J\r\nDTSTART:20261228T090000\r\nRRULE:FREQ=MONTHLY;BYDAY=1MO;COUNT=4'), '2026-12-28')
    expect(odd.events.map((e) => e.date)).toEqual(['2026-12-28'])
    expect(odd.notes.join(' ')).toMatch(/cannot be expanded/)
  })
})

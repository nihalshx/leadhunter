import { describe, expect, it } from 'vitest'
import { describeFollowUp, followUpFromNote } from '../../shared/followup'

const now = new Date(2026, 10, 22, 10, 0) // Sun 22 Nov 2026, 10 am

describe('follow-up dates and times (D1)', () => {
  it('a date and a clock time', () => {
    expect(followUpFromNote('call me on 15 January at 4 pm', now)).toMatchObject({ date: '2027-01-15', time: '16:00' })
  })
  it('day parts: evening = 6 pm, morning = 10 am (editable)', () => {
    expect(followUpFromNote('call back tomorrow evening', now)).toMatchObject({ date: '2026-11-23', time: '18:00' })
    expect(followUpFromNote('next Thursday morning', now, { dayparts: { morning: '09:30' } })).toMatchObject({ date: '2026-11-26', time: '09:30' })
  })
  it('after Diwali (already passed this year → next year), with evening', () => {
    expect(followUpFromNote('call him after Diwali evening', now)).toMatchObject({ date: '2027-10-30', time: '18:00' })
  })
  it('after Pongal / after the new year', () => {
    expect(followUpFromNote('try after pongal', now)?.date).toBe('2027-01-15')
    expect(followUpFromNote('after the new year', now)?.date).toBe('2027-01-02')
  })
  it('no time → date only; past words ignored', () => {
    expect(followUpFromNote('call back next Thursday', now)).toEqual({ date: '2026-11-26', text: 'next Thursday' })
    expect(followUpFromNote('spoke last Monday', now)).toBeNull()
  })
  it('the confirm line', () => {
    expect(describeFollowUp('2027-01-14', '16:00')).toBe('Thu, 14 Jan 2027, 4:00 pm')
  })
})

import { afterEach, describe, it, expect, setSystemTime } from 'bun:test';
import {
  currentBudgetPeriod,
  DEFAULT_BUSINESS_TIMEZONE,
  formatBusinessCalendarDate,
} from './business-calendar-date';

describe('formatBusinessCalendarDate', () => {
  it('formats a known instant in Europe/Zurich as YYYY-MM-DD', () => {
    const d = new Date('2026-06-15T22:30:00.000Z');
    expect(formatBusinessCalendarDate(d)).toBe('2026-06-16');
    expect(DEFAULT_BUSINESS_TIMEZONE).toBe('Europe/Zurich');
  });

  it('accepts an explicit IANA zone', () => {
    const d = new Date('2026-01-01T12:00:00.000Z');
    expect(formatBusinessCalendarDate(d, 'UTC')).toBe('2026-01-01');
  });
});

describe('currentBudgetPeriod', () => {
  afterEach(() => {
    setSystemTime();
  });

  it('is already the next month at 00:30 in Zurich, while it is 23:30 the day before in UTC', () => {
    setSystemTime(new Date('2026-11-30T23:30:00.000Z'));

    expect(currentBudgetPeriod(null)).toEqual({ month: 12, year: 2026 });
    expect(currentBudgetPeriod(1)).toEqual({ month: 12, year: 2026 });
  });
});

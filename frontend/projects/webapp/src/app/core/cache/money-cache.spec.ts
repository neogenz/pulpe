import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MoneyCache } from './money-cache';

const LISTS = [
  ['budget', 'list'],
  ['templates', 'list'],
  ['savings-goals', 'list'],
];
const FIGURES = [
  ['budget', 'details', 'b1'],
  ['budget', 'spread', 's1'],
  ['savings-goals', 'progress', 'g1'],
  ['savings-goals', 'contributions', 'g1'],
  ['savings-goals', 'withdrawals', 'g1'],
  ['savings-goals', 'withdrawal-options'],
  ['assets', 'net-worth'],
];

describe('MoneyCache', () => {
  let cache: MoneyCache;
  const freshOf = (keys: string[][]) =>
    keys.filter((key) => cache.get(key)?.fresh);

  beforeEach(() => {
    cache = TestBed.inject(MoneyCache);
    for (const key of [...LISTS, ...FIGURES]) cache.set(key, {});
  });

  it('ages every domain after a write', () => {
    cache.written();

    expect(freshOf([...LISTS, ...FIGURES])).toEqual([]);
  });

  it('keeps the lists and the charts after a check', () => {
    cache.checked();

    expect(freshOf(FIGURES)).toEqual([]);
    expect(freshOf(LISTS)).toEqual(LISTS);
  });

  it('asks again for a list read before its page opens, unless it was read a moment ago', () => {
    const list = ['budget', 'list'];
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      cache.set(list, ['january']);

      cache.opened(list);
      expect(cache.get(list)?.fresh).toBe(true);

      vi.setSystemTime(Date.now() + 5_000);
      cache.opened(list);
      expect(cache.get(list)).toEqual({ data: ['january'], fresh: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the figures of a page left open for an hour when something is written', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      cache.set(['budget', 'list'], ['january']);
      vi.setSystemTime(Date.now() + 60 * 60 * 1000);

      cache.written();

      expect(cache.get(['budget', 'list'])).toEqual({
        data: ['january'],
        fresh: false,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

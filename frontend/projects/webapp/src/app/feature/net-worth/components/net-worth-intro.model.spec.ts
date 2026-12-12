import { describe, expect, it } from 'vitest';
import {
  INTRO_SAMPLE,
  introTotals,
  primaryAction,
} from './net-worth-intro.model';

describe('net-worth intro model', () => {
  it('should pin the validated sample lines', () => {
    expect(INTRO_SAMPLE.assets.map((line) => line.value)).toEqual([
      4000, 1000, 5000,
    ]);
    expect(INTRO_SAMPLE.debt).toBe(3000);
    expect(INTRO_SAMPLE.savingsLine).toBe(1000);
  });

  it('should derive the story from the sample lines, the net worth never moving on slide 3', () => {
    expect(introTotals(INTRO_SAMPLE)).toEqual({
      gross: 10000,
      net: 7000,
      checkingAfter: 3000,
      savingsAfter: 2000,
    });
  });

  it('should conserve the money moved between the two accounts', () => {
    const [checking, savings] = INTRO_SAMPLE.assets;
    const totals = introTotals(INTRO_SAMPLE);

    expect(totals.checkingAfter + totals.savingsAfter).toBe(
      checking.value + savings.value,
    );
  });

  it.each([
    { step: 0, isEmpty: true, expected: 'next' },
    { step: 1, isEmpty: false, expected: 'next' },
    { step: 2, isEmpty: false, expected: 'done' },
    { step: 2, isEmpty: true, expected: 'add' },
  ])(
    'should pick $expected at step $step when empty is $isEmpty',
    ({ step, isEmpty, expected }) => {
      expect(primaryAction(step, isEmpty)).toBe(expected);
    },
  );
});

import { describe, expect, it } from 'vitest';
import { valuesNoticeOutcome } from './reconcile-values-notice';

describe('valuesNoticeOutcome', () => {
  it.each([
    [{ hasSeen: true, followedBefore: true }, 'none'],
    [{ hasSeen: true, followedBefore: false }, 'none'],
    [{ hasSeen: false, followedBefore: null }, 'none'],
    [{ hasSeen: false, followedBefore: false }, 'mark'],
    [{ hasSeen: false, followedBefore: true }, 'show'],
  ] as const)('should answer %o with %s', (input, outcome) => {
    expect(valuesNoticeOutcome(input)).toBe(outcome);
  });
});

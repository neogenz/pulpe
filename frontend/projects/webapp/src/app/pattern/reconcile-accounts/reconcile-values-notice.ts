export type ValuesNoticeOutcome = 'none' | 'mark' | 'show';

/**
 * Decided once per device, at the first completed comparison whose accounts were read:
 * only who followed an account before it needs to hear that comparing no longer changes values.
 * `followedBefore` is `null` when the accounts were not read (flag off, read failed).
 */
export function valuesNoticeOutcome(input: {
  hasSeen: boolean;
  followedBefore: boolean | null;
}): ValuesNoticeOutcome {
  if (input.hasSeen || input.followedBefore === null) return 'none';
  return input.followedBefore ? 'show' : 'mark';
}

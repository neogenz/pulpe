import { describe, expect, it } from 'vitest';
import { feedbackCreateSchema } from '../schemas.js';
import { refusals } from './test-helpers.js';

const minimalFeedback = {
  overallRating: 4,
  appVersion: '1.4.0',
  iosVersion: '19.0',
};
const parsedMinimalFeedback = { ...minimalFeedback, platform: 'ios' };

describe('feedbackCreateSchema', () => {
  it('accepts web feedback without an iOS version', () => {
    expect(
      feedbackCreateSchema.parse({
        overallRating: 3,
        appVersion: '0.52.0',
        platform: 'web',
      }),
    ).toEqual({ overallRating: 3, appVersion: '0.52.0', platform: 'web' });
  });

  it('accepts Android feedback without an iOS version', () => {
    expect(
      feedbackCreateSchema.parse({
        overallRating: 5,
        appVersion: '0.60.0',
        platform: 'android',
      }),
    ).toEqual({ overallRating: 5, appVersion: '0.60.0', platform: 'android' });
  });

  it('requires an iOS version on iOS feedback', () => {
    expect(
      refusals(feedbackCreateSchema, { overallRating: 3, appVersion: '1.7.0' }),
    ).toEqual(['iosVersion custom iosVersion is required for iOS feedback']);
  });

  it('accepts minimal and complete feedback', () => {
    expect(feedbackCreateSchema.parse(minimalFeedback)).toEqual(
      parsedMinimalFeedback,
    );

    expect(
      feedbackCreateSchema.parse({
        ...minimalFeedback,
        onboarding: 1,
        budgetClarity: 2,
        currentMonth: 3,
        futurePlanning: 4,
        homeClarity: 5,
        comment: '  Simple et utile.  ',
      }),
    ).toEqual({
      ...parsedMinimalFeedback,
      onboarding: 1,
      budgetClarity: 2,
      currentMonth: 3,
      futurePlanning: 4,
      homeClarity: 5,
      comment: 'Simple et utile.',
    });
  });

  it.each([
    ['overallRating', 0, 'too_small'],
    ['overallRating', 6, 'too_big'],
    ['overallRating', 2.5, 'invalid_type'],
    ['onboarding', 0, 'too_small'],
    ['budgetClarity', 6, 'too_big'],
    ['currentMonth', 1.5, 'invalid_type'],
    ['futurePlanning', -1, 'too_small'],
    ['homeClarity', 7, 'too_big'],
  ] as const)('rejects a %s rating of %d', (field, value, code) => {
    expect(
      refusals(feedbackCreateSchema, { ...minimalFeedback, [field]: value }),
    ).toEqual([`${field} ${code}`]);
  });

  it('normalizes a blank comment to absence', () => {
    expect(
      feedbackCreateSchema.parse({ ...minimalFeedback, comment: '   ' }),
    ).toEqual(parsedMinimalFeedback);
  });

  it('measures the comment limit in Unicode code points', () => {
    const emojiAtLimit = '😀'.repeat(1_000);
    const combinedAtLimit = 'e\u0301'.repeat(500);

    expect(
      feedbackCreateSchema.safeParse({
        ...minimalFeedback,
        comment: emojiAtLimit,
      }).success,
    ).toBe(true);
    expect(
      feedbackCreateSchema.safeParse({
        ...minimalFeedback,
        comment: combinedAtLimit,
      }).success,
    ).toBe(true);
    expect(
      refusals(feedbackCreateSchema, {
        ...minimalFeedback,
        comment: `${emojiAtLimit}😀`,
      }),
    ).toEqual([
      'comment custom Too big: expected string to have <=1000 Unicode code points',
    ]);
    expect(
      refusals(feedbackCreateSchema, {
        ...minimalFeedback,
        comment: `${combinedAtLimit}a`,
      }),
    ).toEqual([
      'comment custom Too big: expected string to have <=1000 Unicode code points',
    ]);
  });

  it('rejects oversized text and versions', () => {
    expect(
      refusals(feedbackCreateSchema, {
        ...minimalFeedback,
        comment: 'a'.repeat(1_001),
      }),
    ).toEqual([
      'comment custom Too big: expected string to have <=1000 Unicode code points',
    ]);
    expect(
      refusals(feedbackCreateSchema, {
        ...minimalFeedback,
        appVersion: 'a'.repeat(33),
      }),
    ).toEqual(['appVersion too_big']);
    expect(
      refusals(feedbackCreateSchema, { ...minimalFeedback, iosVersion: '' }),
    ).toEqual([
      'iosVersion too_small',
      'iosVersion custom iosVersion is required for iOS feedback',
    ]);
  });

  it('rejects unknown properties', () => {
    expect(
      refusals(feedbackCreateSchema, { ...minimalFeedback, userId: 'forged' }),
    ).toEqual(['unrecognized_keys userId']);
  });
});

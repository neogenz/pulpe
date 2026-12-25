import { describe, expect, it } from 'vitest';
import { suggestionCreateSchema } from '../schemas.js';
import { refusals } from './test-helpers.js';

const validSuggestion = {
  category: 'idea',
  message: 'Un export CSV',
  platform: 'web',
  appVersion: '1.15.0',
  screen: '/budget/2026-12',
};

describe('suggestionCreateSchema', () => {
  it('accepts a message without category and trims the text fields', () => {
    const { category: _category, ...withoutCategory } = validSuggestion;

    expect(
      suggestionCreateSchema.parse({
        ...withoutCategory,
        message: '  Salut  ',
        appVersion: ' 1.15.0 ',
        screen: ' account ',
      }),
    ).toEqual({
      message: 'Salut',
      platform: 'web',
      appVersion: '1.15.0',
      screen: 'account',
    });
  });

  it.each(['', '   ', '\n\t '])('rejects the blank message %j', (message) => {
    expect(
      refusals(suggestionCreateSchema, { ...validSuggestion, message }),
    ).toEqual(['message too_small']);
  });

  it('counts an emoji as one code point: 2000 pass, 2001 fail', () => {
    expect(
      suggestionCreateSchema.safeParse({
        ...validSuggestion,
        message: '😀'.repeat(2000),
      }).success,
    ).toBe(true);
    expect(
      refusals(suggestionCreateSchema, {
        ...validSuggestion,
        message: '😀'.repeat(2001),
      }),
    ).toEqual([
      'message custom Too big: expected string to have <=2000 Unicode code points',
    ]);
    expect(
      suggestionCreateSchema.safeParse({
        ...validSuggestion,
        message: `  ${'a'.repeat(2000)}  `,
      }).success,
    ).toBe(true);
  });

  it.each(['message', 'appVersion', 'screen'])(
    'rejects a NUL character in %s',
    (field) => {
      expect(
        refusals(suggestionCreateSchema, {
          ...validSuggestion,
          [field]: 'a\0b',
        }),
      ).toEqual([expect.stringContaining(`${field} custom`)]);
    },
  );

  it.each([
    ['an unknown category', { category: 'bug' }, 'category invalid_value'],
    [
      'an unknown field',
      { email: 'someone@example.com' },
      'unrecognized_keys email',
    ],
    ['an unknown platform', { platform: 'desktop' }, 'platform invalid_value'],
    ['a long version', { appVersion: 'x'.repeat(33) }, 'appVersion too_big'],
    ['a blank version', { appVersion: '  ' }, 'appVersion too_small'],
    ['a long screen', { screen: 'x'.repeat(201) }, 'screen too_big'],
    ['an empty screen', { screen: '' }, 'screen too_small'],
  ])('rejects %s', (_case, patch, reason) => {
    expect(
      refusals(suggestionCreateSchema, { ...validSuggestion, ...patch }),
    ).toEqual([reason]);
  });
});

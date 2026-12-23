import { describe, expect, it } from 'vitest';
import { suggestionCreateSchema } from '../schemas.js';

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
      suggestionCreateSchema.safeParse({ ...validSuggestion, message }).success,
    ).toBe(false);
  });

  it('counts an emoji as one code point: 2000 pass, 2001 fail', () => {
    expect(
      suggestionCreateSchema.safeParse({
        ...validSuggestion,
        message: '😀'.repeat(2000),
      }).success,
    ).toBe(true);
    expect(
      suggestionCreateSchema.safeParse({
        ...validSuggestion,
        message: '😀'.repeat(2001),
      }).success,
    ).toBe(false);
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
        suggestionCreateSchema.safeParse({
          ...validSuggestion,
          [field]: 'a\0b',
        }).success,
      ).toBe(false);
    },
  );

  it('rejects an unknown category', () => {
    expect(
      suggestionCreateSchema.safeParse({ ...validSuggestion, category: 'bug' })
        .success,
    ).toBe(false);
  });

  it('rejects an unknown field', () => {
    expect(
      suggestionCreateSchema.safeParse({
        ...validSuggestion,
        email: 'someone@example.com',
      }).success,
    ).toBe(false);
  });

  it('rejects an unknown platform and out-of-range metadata', () => {
    for (const patch of [
      { platform: 'desktop' },
      { appVersion: 'x'.repeat(33) },
      { appVersion: '  ' },
      { screen: 'x'.repeat(201) },
      { screen: '' },
    ]) {
      expect(
        suggestionCreateSchema.safeParse({ ...validSuggestion, ...patch })
          .success,
      ).toBe(false);
    }
  });
});

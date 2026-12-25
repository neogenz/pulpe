import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LOCALES,
  supportedLocaleSchema,
  updateUserSettingsSchema,
  userSettingsSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';
import { DEFAULT_LOCALE, LOCALE_METADATA } from './locale.js';

describe('supportedLocaleSchema', () => {
  it.each(SUPPORTED_LOCALES)('should accept valid locale: %s', (locale) => {
    const result = supportedLocaleSchema.safeParse(locale);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe(locale);
    }
  });

  // Regional variants are rejected on purpose: the region comes from the
  // currency, never from the interface language.
  it.each(['es', 'de-CH', 'fr-FR', 'FR', '', 0, null, undefined])(
    'should reject invalid value: %s',
    (value) => {
      expect(refusals(supportedLocaleSchema, value)).toEqual(['invalid_value']);
    },
  );
});

describe('LOCALE_METADATA', () => {
  it('should cover exactly the supported locales', () => {
    expect(Object.keys(LOCALE_METADATA).sort()).toEqual(
      [...SUPPORTED_LOCALES].sort(),
    );
  });

  it('should name each language in its own language', () => {
    expect(LOCALE_METADATA).toEqual({
      fr: { nativeName: 'Français' },
      en: { nativeName: 'English' },
      de: { nativeName: 'Deutsch' },
      it: { nativeName: 'Italiano' },
    });
  });

  it('should default to a supported locale', () => {
    expect(SUPPORTED_LOCALES).toContain(DEFAULT_LOCALE);
  });
});

describe('user settings locale field', () => {
  it('should preserve an absent server preference', () => {
    const result = userSettingsSchema.parse({
      payDayOfMonth: null,
      currency: 'CHF',
      showCurrencySelector: false,
    });
    expect(result.locale).toBeUndefined();
  });

  it('should accept an update carrying only the locale', () => {
    expect(updateUserSettingsSchema.parse({ locale: 'de' })).toEqual({
      locale: 'de',
    });
  });

  it.each([
    { payDayOfMonth: null },
    { currency: 'EUR' },
    { showCurrencySelector: true },
  ])('should reject locale combined with other settings: %o', (settings) => {
    expect(
      refusals(updateUserSettingsSchema, { locale: 'de', ...settings }),
    ).toEqual(['custom Locale must be updated separately from other settings']);
  });

  it('should accept historical settings together without locale', () => {
    const settings = {
      payDayOfMonth: null,
      currency: 'EUR',
      showCurrencySelector: true,
    } as const;

    expect(updateUserSettingsSchema.parse(settings)).toEqual(settings);
  });

  it('should reject an unsupported locale on update', () => {
    expect(refusals(updateUserSettingsSchema, { locale: 'es' })).toEqual([
      'locale invalid_value',
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { passwordCriteria } from './password-criteria';

describe('passwordCriteria', () => {
  function met(password: string): Record<string, boolean> {
    return Object.fromEntries(
      passwordCriteria(password).map((criterion) => [
        criterion.labelKey,
        criterion.isMet,
      ]),
    );
  }

  it('flags every criterion unmet on an empty password', () => {
    expect(met('')).toEqual({
      'form.passwordCriteria.minLength': false,
      'form.passwordCriteria.hasNumber': false,
      'form.passwordCriteria.hasLetter': false,
    });
  });

  it('counts seven characters as too short', () => {
    expect(met('abcd123')['form.passwordCriteria.minLength']).toBe(false);
  });

  it('flags only the missing number on a long letters-only password', () => {
    expect(met('abcdefgh')).toEqual({
      'form.passwordCriteria.minLength': true,
      'form.passwordCriteria.hasNumber': false,
      'form.passwordCriteria.hasLetter': true,
    });
  });

  it('flags only the missing letter on a digits-only password', () => {
    expect(met('12345678')).toEqual({
      'form.passwordCriteria.minLength': true,
      'form.passwordCriteria.hasNumber': true,
      'form.passwordCriteria.hasLetter': false,
    });
  });

  it('meets everything on a valid password, including non-ASCII letters', () => {
    expect(met('abcd1234')).toEqual({
      'form.passwordCriteria.minLength': true,
      'form.passwordCriteria.hasNumber': true,
      'form.passwordCriteria.hasLetter': true,
    });
    expect(met('héllø123')['form.passwordCriteria.hasLetter']).toBe(true);
  });
});

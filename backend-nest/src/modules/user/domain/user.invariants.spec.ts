import { describe, expect, it } from 'bun:test';
import { UserInvariants } from './user.invariants';

const JANE = { firstName: 'Jane', lastName: 'Doe' };

describe('UserInvariants.validateProfileUpdate', () => {
  it.each([
    ['a first name of spaces', { firstName: '   ' }, ['firstName']],
    ['an empty last name', { lastName: '' }, ['lastName']],
  ])('refuses %s', (_, patch, fields) => {
    expect(() =>
      UserInvariants.validateProfileUpdate({ ...JANE, ...patch }),
    ).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRED_DATA_MISSING',
        details: { fields },
      }),
    );
  });

  it.each(['firstName', 'lastName'])(
    'refuses a %s over 50 characters',
    (key) => {
      UserInvariants.validateProfileUpdate({ ...JANE, [key]: 'a'.repeat(50) });

      expect(() =>
        UserInvariants.validateProfileUpdate({
          ...JANE,
          [key]: 'a'.repeat(51),
        }),
      ).toThrow(
        expect.objectContaining({
          code: 'ERR_VALIDATION_FAILED',
          details: { reason: `${key} must be at most 50 characters` },
        }),
      );
    },
  );
});

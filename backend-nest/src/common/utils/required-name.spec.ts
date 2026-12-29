import { describe, expect, it } from 'bun:test';
import { assertNameNotBlank } from './required-name';

describe('assertNameNotBlank', () => {
  it.each(['', '   '])('refuses %j', (name) => {
    expect(() => assertNameNotBlank(name)).toThrow(
      expect.objectContaining({
        code: 'ERR_REQUIRED_DATA_MISSING',
        details: { fields: ['name'] },
      }),
    );
  });

  it.each(['Loyer', undefined])('accepts %j', (name) => {
    expect(() => assertNameNotBlank(name)).not.toThrow();
  });
});

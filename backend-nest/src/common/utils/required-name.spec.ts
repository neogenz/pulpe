import { describe, expect, it } from 'bun:test';
import { BusinessException } from '@common/exceptions/business.exception';
import { assertNameNotBlank } from './required-name';

describe('assertNameNotBlank', () => {
  it.each(['', '   '])('refuses %j', (name) => {
    expect(() => assertNameNotBlank(name)).toThrow(BusinessException);
  });

  it.each(['Loyer', undefined])('accepts %j', (name) => {
    expect(() => assertNameNotBlank(name)).not.toThrow();
  });
});

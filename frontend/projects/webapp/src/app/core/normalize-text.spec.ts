import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize-text';

describe('normalizeText', () => {
  it.each(['Santé', 'SANTE', 'Sante\u0301'])(
    'should fold the case and the accents of %s',
    (text) => {
      expect(normalizeText(text)).toBe('sante');
    },
  );
});

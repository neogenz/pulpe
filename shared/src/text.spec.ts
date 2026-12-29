import { describe, expect, it } from 'vitest';
import { foldForSearch } from './text.js';

describe('foldForSearch', () => {
  it.each(['Santé', 'SANTE', 'Sante\u0301'])(
    'folds the case and the accents of %s',
    (text) => {
      expect(foldForSearch(text)).toBe('sante');
    },
  );

  it('reads ß as ss and leaves the marks that change a word', () => {
    expect(foldForSearch('Straße')).toBe('strasse');
    expect(foldForSearch('^')).toBe('^');
    expect(foldForSearch('が')).not.toBe(foldForSearch('か'));
  });
});

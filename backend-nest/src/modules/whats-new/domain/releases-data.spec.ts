import { describe, expect, it } from 'bun:test';
import { RELEASES } from './releases-data';

const titles = (items: { title: string }[] = []) =>
  items.map(({ title }) => title);

describe('RELEASES', () => {
  it.each([
    [
      'ios',
      [
        'A fresh look for Pulpe on iPhone',
        'What’s left to check, right on the home screen',
        'Clearer goals',
        'Checked balance next to what’s left to spend',
      ],
      [],
    ],
    [
      'android',
      ['Checked balance next to what’s left to spend', 'Find tags faster'],
      ['Checked balance to the cent', 'Tags above the keyboard'],
    ],
  ] as const)(
    'keeps the translations of the notes picked for %s',
    (phone, features, fixes) => {
      const release = RELEASES.find(
        ({ version, platforms }) =>
          version === '0.60.0' && platforms.includes(phone),
      );

      expect(titles(release?.translations?.en?.features)).toEqual([
        ...features,
      ]);
      expect(titles(release?.translations?.en?.fixes)).toEqual([...fixes]);
    },
  );
});

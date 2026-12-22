import { describe, expect, it } from 'bun:test';
import {
  isDemoEmail,
  issueDescription,
  issueTitle,
  startOfZurichDay,
  suggestionIssueInput,
} from './suggestion-rules';

describe('isDemoEmail', () => {
  it('matches the demo account format only', () => {
    expect(
      isDemoEmail('demo-3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c@pulpe.app'),
    ).toBe(true);
    expect(isDemoEmail('maxime@pulpe.app')).toBe(false);
    expect(
      isDemoEmail('demo-3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c@pulpe.app.evil'),
    ).toBe(false);
    expect(
      isDemoEmail('xdemo-3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c@pulpe.app'),
    ).toBe(false);
    expect(isDemoEmail('demo-short@pulpe.app')).toBe(false);
  });
});

describe('startOfZurichDay', () => {
  it('puts 23:59 and 00:01 Zurich time on two different days', () => {
    // 2026-12-12 is winter time, UTC+1.
    const lateEvening = new Date('2026-12-12T22:59:00Z');
    const justAfterMidnight = new Date('2026-12-12T23:01:00Z');

    expect(startOfZurichDay(lateEvening).toISOString()).toBe(
      '2026-12-11T23:00:00.000Z',
    );
    expect(startOfZurichDay(justAfterMidnight).toISOString()).toBe(
      '2026-12-12T23:00:00.000Z',
    );
  });

  it('follows summer time', () => {
    expect(
      startOfZurichDay(new Date('2026-07-01T10:00:00Z')).toISOString(),
    ).toBe('2026-06-30T22:00:00.000Z');
  });
});

describe('issueTitle', () => {
  it('takes the first non-empty line', () => {
    expect(issueTitle('  Salut\n\nsuite')).toBe('Salut');
    expect(issueTitle('\n\n  Deux   espaces\tici \nsuite')).toBe(
      'Deux espaces ici',
    );
  });

  it('cuts a long line at the last space before the 60th character', () => {
    const line = `${'mot '.repeat(18)}fin`;
    expect(Array.from(line)).toHaveLength(75);

    expect(issueTitle(line)).toBe(`${'mot '.repeat(14)}mot…`);
  });

  it('hard-cuts a 70-character line without spaces at 60', () => {
    expect(issueTitle('a'.repeat(70))).toBe(`${'a'.repeat(60)}…`);
  });

  it('keeps a 60-character line as is', () => {
    expect(issueTitle('a'.repeat(60))).toBe('a'.repeat(60));
  });
});

describe('issueDescription', () => {
  it('lists the message then the metadata in the ticket order', () => {
    expect(
      issueDescription(
        {
          category: 'problem',
          message: 'Le total est faux\nsur décembre',
          platform: 'ios',
          appVersion: '1.15.0',
          screen: 'account',
        },
        'b9c1f6c2-6e1a-4f55-9d0c-2f9a3e7b1c11',
        'lea@example.com',
      ),
    ).toBe(
      [
        'Le total est faux',
        'sur décembre',
        '',
        '---',
        'Catégorie : Un problème',
        'E-mail : lea@example.com',
        'Plateforme : ios',
        'Version : 1.15.0',
        'Écran : account',
        'Message : b9c1f6c2-6e1a-4f55-9d0c-2f9a3e7b1c11',
      ].join('\n'),
    );
  });
});

describe('suggestionIssueInput', () => {
  const base = {
    message: 'Salut',
    platform: 'web' as const,
    appVersion: '1.15.0',
    screen: '/budget/2026-12',
  };

  it.each([
    ['idea', 'b34fc073-37c2-4602-b2f3-671816831b60', 'Une idée'],
    ['problem', '9d52ff4a-6bd2-4c77-b9da-0332c12973fb', 'Un problème'],
    ['question', 'd43e8f07-3603-4c22-a4ce-d476c8a065f1', 'Une question'],
    [undefined, 'd3e1ca84-a992-424a-a51b-7ce4a19d5444', 'Non classé'],
  ] as const)(
    'maps category %p to its Linear label',
    (category, labelId, labelName) => {
      const input = suggestionIssueInput(
        { ...base, category },
        'id-1',
        'a@b.c',
      );

      expect(input.id).toBe('id-1');
      expect(input.teamId).toBe('0555f61b-9e68-4d5b-bc75-11b5b8a7c3d0');
      expect(input.stateId).toBe('b13e9a95-abec-421d-967d-30bb5d7bc04b');
      expect(input.labelIds).toEqual([labelId]);
      expect(input.description).toContain(`Catégorie : ${labelName}\n`);
    },
  );
});

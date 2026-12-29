import { describe, it, expect } from 'bun:test';
import { whatsNewResponseSchema } from 'pulpe-shared';
import {
  buildWhatsNewResponse,
  type Release,
  type WhatsNewPlatform,
} from './whats-new-payload';
import { compareSemver } from '@common/utils/semver-compare';

const note = (title: string, ...inApp: WhatsNewPlatform[]) => ({
  title,
  description: 'New',
  inApp,
});

const versionsOf = (
  response: ReturnType<typeof buildWhatsNewResponse>,
): string[] => response.data.entries.map((entry) => entry.version);

describe('compareSemver', () => {
  it('compares double-digit segments numerically, not lexicographically', () => {
    expect(compareSemver('0.9.0', '0.10.0')).toBeLessThan(0);
    expect(compareSemver('0.10.0', '0.9.0')).toBeGreaterThan(0);
  });

  it('returns zero for equal versions', () => {
    expect(compareSemver('1.2.3', '1.2.3')).toBe(0);
  });
});

describe('buildWhatsNewResponse', () => {
  it.each([
    ['en', 'What’s new in version 1.3.2', 'Monthly trajectory'],
    ['de', 'Neu in Version 1.3.2', 'Monatsverlauf'],
    ['it', 'Novità della versione 1.3.2', 'Andamento mensile'],
  ] as const)('renders the 1.3.2 feed in %s', (locale, title, marker) => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.3.2', lastSeenVersion: '1.3.1', locale },
      'ios',
    );

    expect(response.data.entries).toHaveLength(1);
    expect(response.data.entries[0]?.title).toBe(title);
    expect(response.data.entries[0]?.body).toContain(marker);
    expect(response.data.entries[0]?.body).not.toContain(
      'Trajectoire mensuelle',
    );
  });

  it('defaults an omitted locale to the canonical French copy', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.3.2', lastSeenVersion: '1.3.1' },
      'ios',
    );

    expect(response.data.entries[0]?.title).toBe(
      'Nouveautés de la version 1.3.2',
    );
    expect(response.data.entries[0]?.body).toContain('Trajectoire mensuelle');
  });

  it('falls back the whole historical entry to French without mixing copies', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.3.0', lastSeenVersion: '1.2.2', locale: 'de' },
      'ios',
    );

    expect(response.data.entries[0]?.title).toBe(
      'Nouveautés de la version 1.3.0',
    );
    expect(response.data.entries[0]?.body).toContain(
      'Des objectifs plus flexibles',
    );
    expect(response.data.entries[0]?.body).not.toContain('Neu in Version');
  });

  // An Android-only release has no App Store version to borrow, and the two
  // feeds must not leak into each other because of it.
  it('serves a release without an iOS marketing version to Android alone', () => {
    const androidOnly: Release = {
      version: '0.44.0',
      date: '2026-09-01',
      changes: {
        features: [note('Le budget dans ta poche', 'ios', 'android')],
        fixes: [],
      },
    };
    const query = { currentVersion: '0.44.0', lastSeenVersion: '0.43.0' };

    expect(
      versionsOf(buildWhatsNewResponse(query, 'android', [androidOnly])),
    ).toEqual(['0.44.0']);
    expect(
      buildWhatsNewResponse(query, 'ios', [androidOnly]).data.entries,
    ).toEqual([]);
  });

  it('returns an empty feed when last-seen equals current version', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.1.0', lastSeenVersion: '1.1.0' },
      'ios',
    );

    expect(response.data.entries).toEqual([]);
  });

  it('returns an empty feed when a newer iOS version has no user-facing release data', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.1.1', lastSeenVersion: '1.1.0' },
      'ios',
    );

    expect(response.data.entries).toEqual([]);
  });

  it('includes releases strictly newer than last-seen, excluding last-seen itself', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.1.0', lastSeenVersion: '1.0.3' },
      'ios',
    );

    expect(versionsOf(response)).toEqual(['1.0.4', '1.1.0']);
  });

  it('includes the current version and excludes anything above it', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.0.4', lastSeenVersion: '1.0.0' },
      'ios',
    );

    expect(versionsOf(response)).toEqual(['1.0.3', '1.0.4']);
  });

  it('aggregates multiple skipped versions ordered ascending', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.1.0', lastSeenVersion: '1.0.0' },
      'ios',
    );

    expect(versionsOf(response)).toEqual(['1.0.3', '1.0.4', '1.1.0']);
  });

  it('groups product releases that shipped in the same iOS binary', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.0.0', lastSeenVersion: '0.9.0' },
      'ios',
    );

    expect(versionsOf(response)).toEqual(['1.0.0']);
    expect(response.data.entries[0]?.body).toContain('Multi-devise EUR/CHF');
    expect(response.data.entries[0]?.body).toContain(
      "Confirmation de sortie de l'onboarding",
    );
    expect(response.data.entries[0]?.publishedAt).toBe('2026-05-05');
  });

  it('renders a markdown feature-then-fix body and a schema-valid payload', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '1.1.0', lastSeenVersion: '1.0.4' },
      'ios',
    );

    expect(whatsNewResponseSchema.safeParse(response).success).toBe(true);
    expect(response.data.entries).toHaveLength(1);

    const entry = response.data.entries[0];
    expect(entry.version).toBe('1.1.0');
    expect(entry.title).toBe('Nouveautés de la version 1.1.0');
    expect(entry.publishedAt).toBe('2026-07-01');
    expect(entry.body.split('\n')).toHaveLength(4);
    expect(entry.body.startsWith('- **Lisser une dépense** — ')).toBe(true);
    expect(entry.body).not.toContain('Sécurité renforcée');
    expect(entry.body).toContain('\n- **Gérer tes transactions** — ');
    expect(entry.body).toContain('\n- **Plus fluide au quotidien** — ');
    expect(entry.body).not.toContain('(iOS)');
  });

  it('validates the complete mapped release dataset', () => {
    expect(() =>
      buildWhatsNewResponse(
        { currentVersion: '99.99.99', lastSeenVersion: '0.0.0' },
        'ios',
      ),
    ).not.toThrow();
  });
});

describe('the notes of each phone', () => {
  it.each([
    [
      'ios',
      '1.14.0',
      [
        'A fresh look for Pulpe on iPhone',
        'What’s left to check, right on the home screen',
        'Clearer goals',
        'Checked balance next to what’s left to spend',
      ],
    ],
    [
      'android',
      '0.60.0',
      [
        'Checked balance next to what’s left to spend',
        'Find tags faster',
        'Checked balance to the cent',
        'Tags above the keyboard',
      ],
    ],
  ] as const)(
    'shows the notes of 0.60.0 picked for %s, translated',
    (phone, currentVersion, titles) => {
      const { entries } = buildWhatsNewResponse(
        { currentVersion, lastSeenVersion: '0.0.0', locale: 'en' },
        phone,
      ).data;
      const { version, body } = entries.at(-1)!;

      expect(version).toBe(currentVersion);
      expect(
        [...body.matchAll(/^- \*\*(.+)\*\* — /gm)].map((m) => m[1]),
      ).toEqual([...titles]);
    },
  );

  const translatedTo = (language: string) => ({
    changes: {
      features: [note(`web ${language}`), note(`ios ${language}`)],
      fixes: [note(`android ${language}`)],
    },
  });
  const release: Release = {
    version: '9.9.9',
    iosVersion: '2.0.0',
    date: '2026-09-08',
    changes: {
      features: [note('web fr'), note('ios fr', 'ios')],
      fixes: [note('android fr', 'android')],
    },
    translations: {
      en: translatedTo('en'),
      de: translatedTo('de'),
      it: translatedTo('it'),
    },
  };

  it.each(['fr', 'en', 'de', 'it'] as const)(
    'gives each phone its own notes under its own version in %s',
    (locale) => {
      for (const [phone, currentVersion] of [
        ['ios', '2.0.0'],
        ['android', '9.9.9'],
      ] as const) {
        const { entries } = buildWhatsNewResponse(
          { currentVersion, lastSeenVersion: '0.0.0', locale },
          phone,
          [release],
        ).data;

        expect(entries).toMatchObject([
          { version: currentVersion, body: `- **${phone} ${locale}** — New` },
        ]);
      }
    },
  );

  it('leaves out a release without a note for the phone', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '9.9.9', lastSeenVersion: '0.0.0' },
      'android',
      [{ ...release, changes: { ...release.changes, fixes: [] } }],
    );

    expect(response.data.entries).toEqual([]);
  });

  it('reads the same release out of range under the iOS numbering', () => {
    const response = buildWhatsNewResponse(
      { currentVersion: '9.9.9', lastSeenVersion: '9.9.8' },
      'ios',
      [release],
    );

    expect(response.data.entries).toEqual([]);
  });
});

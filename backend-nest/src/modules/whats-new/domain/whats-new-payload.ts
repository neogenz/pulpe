import type {
  SupportedLocale,
  WhatsNewQuery,
  WhatsNewResponse,
} from 'pulpe-shared';
import { compareSemver } from '@common/utils/semver-compare';
import changelog from '../../../../../landing/data/releases.json';

export type WhatsNewPlatform = 'android' | 'ios';

interface Note {
  title: string;
  description: string;
  /** The phones that show it after an update. Only the French notes carry it. */
  inApp?: string[];
}

type Changes = Record<'features' | 'fixes', Note[]>;

export interface Release {
  version: string;
  /** App Store version, absent when the release never reached the App Store. */
  iosVersion?: string;
  date: string;
  changes: Changes;
  translations?: Partial<Record<SupportedLocale, { changes: Changes }>>;
}

function notesFor(
  { changes, translations }: Release,
  phone: WhatsNewPlatform,
  locale: SupportedLocale,
): Note[] {
  const copy = translations?.[locale]?.changes ?? changes;
  // A translated note has the same index as the French one.
  return (['features', 'fixes'] as const).flatMap((kind) =>
    copy[kind].filter((_, index) =>
      changes[kind][index].inApp?.includes(phone),
    ),
  );
}

function titleForLocale(locale: SupportedLocale, version: string): string {
  switch (locale) {
    case 'fr':
      return `Nouveautés de la version ${version}`;
    case 'en':
      return `What’s new in version ${version}`;
    case 'de':
      return `Neu in Version ${version}`;
    case 'it':
      return `Novità della versione ${version}`;
  }
}

export function buildWhatsNewResponse(
  { currentVersion, lastSeenVersion, locale: asked = 'fr' }: WhatsNewQuery,
  phone: WhatsNewPlatform,
  releases = changelog as readonly Release[],
): WhatsNewResponse {
  const releasesByVersion = new Map<string, Release[]>();
  for (const release of releases) {
    // An iPhone reports its App Store version, an Android phone the repo version.
    const version = phone === 'ios' ? release.iosVersion : release.version;
    if (
      version === undefined ||
      notesFor(release, phone, 'fr').length === 0 ||
      compareSemver(version, lastSeenVersion) <= 0 ||
      compareSemver(version, currentVersion) > 0
    ) {
      continue;
    }
    releasesByVersion.set(version, [
      ...(releasesByVersion.get(version) ?? []),
      release,
    ]);
  }

  const entries = [...releasesByVersion]
    .sort(([a], [b]) => compareSemver(a, b))
    .map(([version, shipped]) => {
      const locale = shipped.every(({ translations }) => translations?.[asked])
        ? asked
        : 'fr';
      return {
        version,
        title: titleForLocale(locale, version),
        body: shipped
          .flatMap((release) => notesFor(release, phone, locale))
          .map(({ title, description }) => `- **${title}** — ${description}`)
          .join('\n'),
        publishedAt: shipped
          .map(({ date }) => date)
          .reduce((latest, date) => (date > latest ? date : latest)),
      };
    });

  return { success: true, data: { entries } };
}

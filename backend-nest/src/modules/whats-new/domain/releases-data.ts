import type { SupportedLocale } from 'pulpe-shared';
import landingReleases from '../../../../../landing/data/releases.json';

interface ChangeItem {
  title: string;
  description: string;
}

interface LocalizedChanges {
  features: ChangeItem[];
  fixes: ChangeItem[];
}

export type WhatsNewTranslatedLocale = Exclude<SupportedLocale, 'fr'>;

export interface WhatsNewReleaseEntry {
  version: string;
  /** App Store version, absent when the release never reached the App Store. */
  iosVersion?: string;
  date: string;
  platforms: ('android' | 'ios' | 'web')[];
  changes: LocalizedChanges & { technical: ChangeItem[] };
  translations?: Partial<Record<WhatsNewTranslatedLocale, LocalizedChanges>>;
}

type LandingItem = ChangeItem & { inApp?: string[] };

interface LandingRelease {
  version: string;
  iosVersion?: string;
  date: string;
  changes: Record<'features' | 'fixes' | 'technical', LandingItem[]>;
  translations?: Record<string, { changes: LocalizedChanges }>;
}

function entryFor(
  { version, iosVersion, date, changes, translations = {} }: LandingRelease,
  phone: 'android' | 'ios',
): WhatsNewReleaseEntry {
  // Only the French notes carry `inApp`; a translated note has the same index.
  const select = ({ features, fixes }: LocalizedChanges): LocalizedChanges => ({
    features: features.filter((_, index) =>
      changes.features[index].inApp?.includes(phone),
    ),
    fixes: fixes.filter((_, index) =>
      changes.fixes[index].inApp?.includes(phone),
    ),
  });

  return {
    version,
    iosVersion,
    date,
    platforms: [phone],
    changes: { ...changes, ...select(changes) },
    translations: Object.fromEntries(
      Object.entries(translations).map(([locale, copy]) => [
        locale,
        select(copy.changes),
      ]),
    ),
  };
}

/** The notes each phone shows after an update: the public changelog's `inApp` items. */
export const RELEASES: WhatsNewReleaseEntry[] = (
  landingReleases as LandingRelease[]
).flatMap((release) => [
  entryFor(release, 'ios'),
  entryFor(release, 'android'),
]);

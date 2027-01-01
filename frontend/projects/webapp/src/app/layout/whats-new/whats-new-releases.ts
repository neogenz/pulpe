import type { SupportedLocale } from 'pulpe-shared';

interface WhatsNewRelease {
  readonly version: string;
  readonly features: Readonly<Record<SupportedLocale, readonly string[]>>;
}

export const LATEST_RELEASE: WhatsNewRelease = {
  version: '0.68.0',
  features: {
    fr: [
      'Comparer avec mes comptes',
      'Tes tags au même endroit',
      'Une idée ? Un souci ?',
    ],
    en: [
      'Compare with my accounts',
      'My tags on the web',
      'An idea? A problem?',
    ],
    de: [
      'Mit meinen Konten vergleichen',
      'Meine Tags im Web',
      'Eine Idee? Ein Problem?',
    ],
    it: [
      'Confronta con i miei conti',
      'I miei tag sul web',
      "Un'idea? Un problema?",
    ],
  },
};

export function featuresForLocale(locale: string): readonly string[] {
  return (
    LATEST_RELEASE.features[locale as SupportedLocale] ??
    LATEST_RELEASE.features.fr
  );
}

interface SilentWhatsNewRelease {
  readonly version: string;
  readonly reason: string;
}

/** Why the current product version shows no toast; `null` when `LATEST_RELEASE` announces it. */
export const SILENT_RELEASE: SilentWhatsNewRelease | null = {
  version: '0.68.3',
  reason:
    'Boutons du site pulpe.app sur Android uniquement, sans changement dans la webapp',
};

import type { SupportedLocale } from 'pulpe-shared';

export interface WhatsNewRelease {
  readonly version: string;
  readonly features: Readonly<Record<SupportedLocale, readonly string[]>>;
}

export const LATEST_RELEASE: WhatsNewRelease = {
  version: '0.66.0',
  features: {
    fr: [
      '« Comparer avec mes comptes » refait',
      'Les mouvements qui expliquent un écart',
    ],
    en: ['“Compare with my accounts” redesigned', 'The movements behind a gap'],
    de: [
      '«Mit meinen Konten vergleichen» neu gestaltet',
      'Die Bewegungen hinter einer Differenz',
    ],
    it: [
      '«Confronta con i miei conti» rifatto',
      'I movimenti dietro una differenza',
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
  version: '0.67.0',
  reason:
    'Seule correction visible dans la webapp : le nom de l’interrupteur « Déjà pointé » pour les lecteurs d’écran ; Mon patrimoine reste en alpha pour les testeurs',
};

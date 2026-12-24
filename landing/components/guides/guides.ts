import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getDictionary } from "@/content/dictionary";
import { socialMetadata } from "@/lib/metadata";
import { localizedPath } from "@/lib/routes";
import { GUIDE_CHROMES, type GuideLocale } from "./chrome";
import { DE_GUIDES, type DE_GUIDE_LIST } from "./guides.de";
import { IT_GUIDES, type IT_GUIDE_LIST } from "./guides.it";

// Single source of truth: the /conseils-budget index, sitemap, and article
// metadata all read this registry. Publishing requires an entry here and an
// article in `articles.ts`, which the compiler asks for.
export interface Guide {
  slug: string;
  title: string;
  description: string;
  /** Date ISO yyyy-mm-dd. */
  publishedAt: string;
  /** ISO yyyy-mm-dd date feeding JSON-LD dateModified and sitemap lastmod. */
  updatedAt: string;
  readingMinutes: number;
  /**
   * Shared by the versions of one article in several languages, so each lists
   * the others as hreflang alternates. Absent on an article with no
   * translation: an alternate must never point at a page that does not exist.
   */
  translationKey?: string;
}

const FR_GUIDES = [
  {
    slug: "comment-faire-son-budget-en-suisse",
    translationKey: "how-to",
    title: "Comment faire son budget en Suisse",
    description:
      "La méthode en quatre étapes pour poser ton budget suisse : revenus, prévisions, épargne, et le disponible à dépenser qui reste chaque mois.",
    publishedAt: "2026-08-13",
    updatedAt: "2026-08-14",
    readingMinutes: 6,
  },
  {
    slug: "budgeter-primes-maladie",
    title:
      "Primes maladie 2027 : comment provisionner la hausse dans ton budget",
    description:
      "La prime moyenne passe à 412 CHF en 2027, soit +5,0 %. Voici comment répartir la hausse sur les mois qui restent, sans attendre la facture de janvier.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-10-09",
    readingMinutes: 8,
  },
  {
    slug: "meilleure-app-budget-suisse",
    translationKey: "best-app",
    title: "Meilleure app de budget en Suisse : comparatif 2027",
    description:
      "Dix apps de budget utilisables en Suisse comparées sur le prix, les langues, le franc suisse et la connexion bancaire, avec la limite de chacune. Sans classement payant.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-12-06",
    readingMinutes: 7,
  },
  {
    slug: "modele-budget-excel-suisse",
    translationKey: "excel-template",
    title: "Modèle de budget Excel gratuit pour la Suisse (2027, 12 mois)",
    description:
      "Télécharge un modèle de budget Excel gratuit, en francs, sur douze mois, avec impôts, primes, Serafe et 3e pilier. Sans inscription, compatible Google Sheets et Numbers.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 4,
  },
  {
    slug: "app-budget-sans-connexion-bancaire",
    translationKey: "no-bank",
    title: "App de budget sans connexion bancaire en Suisse : 6 options 2027",
    description:
      "Six apps de budget qui fonctionnent en Suisse sans accès à ta banque, avec leurs prix vérifiés, et la routine pour tenir ton budget à la main en dix minutes par semaine.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 5,
  },
  {
    slug: "alternative-ynab-suisse",
    title: "Alternative à YNAB en Suisse : options gratuites en français",
    description:
      "YNAB est en dollars et en anglais. Voici les alternatives suisses, gratuites ou en francs, pour planifier son budget sans compte bancaire branché.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-12-06",
    readingMinutes: 8,
  },
  {
    slug: "pulpe-vs-budgetch",
    title: "Pulpe ou BudgetCH : quelle app de budget choisir ?",
    description:
      "Deux apps gratuites, deux métiers. BudgetCH suit le mois. Pulpe projette l’année. Voici pour qui chacune convient.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-08-18",
    readingMinutes: 6,
  },
  {
    slug: "pulpe-vs-budgethub",
    title: "Pulpe ou BudgetHub : quelle app de budget choisir ?",
    description:
      "Deux apps suisses sans connexion bancaire obligatoire. L’une importe tes CSV et propose une IA. L’autre projette tes mois à venir, gratuitement et sans plafond.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-12-06",
    readingMinutes: 6,
  },
  {
    slug: "budget-mensuel-suisse-exemple",
    title: "Exemple de budget mensuel en Suisse",
    description:
      "Trois budgets types (jeune actif, couple, étudiant) avec salaire médian, loyer et primes, puis ce qu’il reste si tu regardes l’année, pas seulement le mois.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-08-18",
    readingMinutes: 8,
  },
  {
    slug: "epargner-avec-salaire-suisse",
    title: "Combien épargner avec un salaire suisse ?",
    description:
      "Repères autour du salaire médian de 7’024 CHF, méthode « payer son épargne d’abord », fonds de secours et pilier 3a, sans viser un pourcentage magique.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-08-18",
    readingMinutes: 8,
  },
] as const satisfies readonly Guide[];

export const GUIDES: readonly Guide[] = FR_GUIDES;

export type GuideSlug<Locale extends GuideLocale> = {
  fr: (typeof FR_GUIDES)[number]["slug"];
  de: (typeof DE_GUIDE_LIST)[number]["slug"];
  it: (typeof IT_GUIDE_LIST)[number]["slug"];
}[Locale];

export interface Article {
  /** Plain strings feed both the visible FAQ and its JSON-LD. */
  faq?: { question: string; answer: string }[];
  /** Names the feature the article leads to, instead of the generic chrome CTA. */
  cta?: { lead: string; button: string };
  related?: readonly string[];
  calculator?: boolean;
  body: ReactNode;
}

export const GUIDES_BY_LOCALE: Record<GuideLocale, readonly Guide[]> = {
  fr: GUIDES,
  de: DE_GUIDES,
  it: IT_GUIDES,
};

export function guidePath(locale: GuideLocale, slug: string): string {
  return localizedPath(locale, `${GUIDE_CHROMES[locale].sectionPath}/${slug}`);
}

/**
 * hreflang map for an article: itself plus every translation sharing its
 * `translationKey`, and `x-default` on the French version when there is one.
 * `undefined` when the article exists in a single language.
 */
export function guideLanguages(
  guide: Guide,
): Record<string, string> | undefined {
  const { translationKey } = guide;
  if (!translationKey) return undefined;
  const versions = (Object.keys(GUIDES_BY_LOCALE) as GuideLocale[]).flatMap(
    (locale) => {
      const match = GUIDES_BY_LOCALE[locale].find(
        (candidate) => candidate.translationKey === translationKey,
      );
      return match ? [[locale, guidePath(locale, match.slug)] as const] : [];
    },
  );
  if (versions.length < 2) return undefined;
  const languages: Record<string, string> = Object.fromEntries(versions);
  languages["x-default"] = languages.fr ?? versions[0][1];
  return languages;
}

export function findGuide(
  locale: GuideLocale,
  slug: string,
): Guide | undefined {
  return GUIDES_BY_LOCALE[locale].find((candidate) => candidate.slug === slug);
}

export async function guideMetadata(
  guide: Guide,
  locale: GuideLocale = "fr",
): Promise<Metadata> {
  const chrome = GUIDE_CHROMES[locale];
  const path = guidePath(locale, guide.slug);
  const social = socialMetadata({
    locale,
    path,
    title: `${guide.title} | Pulpe`,
    description: guide.description,
    imageAlt: (await getDictionary(locale)).site.socialImageAlt,
    type: "article",
    alternateLocale: [...(chrome.alternateLocale ?? [])],
  });
  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: path, languages: guideLanguages(guide) },
    ...social,
    openGraph: {
      ...social.openGraph,
      type: "article",
      // Swiss readers: `OPEN_GRAPH_LOCALE` says de_DE and it_IT.
      locale: chrome.inLanguage.replace("-", "_"),
      publishedTime: guide.publishedAt,
      modifiedTime: guide.updatedAt,
    },
  };
}

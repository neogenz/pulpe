import type { Metadata } from "next";
import { getDictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";
import { pageMetadata, rootMetadata } from "@/lib/metadata";
import {
  alternatesFor,
  ANDROID_ROUTE,
  ASSISTANT_ROUTE,
  GUIDE_ROUTE,
  type Route,
} from "@/lib/routes";

// Page metadata is defined once and shared by the French and prefixed shells.
// Duplicating it would let the two variants drift silently in search results.

export async function homeMetadata(locale: Locale): Promise<Metadata> {
  const { site } = await getDictionary(locale);
  return {
    ...rootMetadata(locale, site),
    alternates: {
      ...alternatesFor(locale, "/"),
      ...(locale === "fr" ? { types: { "text/markdown": "/index.md" } } : {}),
    },
  };
}

async function sectionMetadata(
  locale: Locale,
  route: Route,
  section: "changelog" | "support" | "guide" | "assistant" | "androidBeta",
  type?: "article",
): Promise<Metadata> {
  const { metaTitle, metaDescription } = (await getDictionary(locale))[section];
  return pageMetadata({
    locale,
    title: metaTitle,
    description: metaDescription,
    alternates: alternatesFor(locale, route),
    type,
  });
}

export const changelogMetadata = (locale: Locale) =>
  sectionMetadata(locale, "/changelog", "changelog");

export const supportMetadata = (locale: Locale) =>
  sectionMetadata(locale, "/support", "support");

export const supportGuideMetadata = (locale: Locale) =>
  sectionMetadata(locale, GUIDE_ROUTE, "guide", "article");

export const supportAssistantMetadata = (locale: Locale) =>
  sectionMetadata(locale, ASSISTANT_ROUTE, "assistant", "article");

export const androidBetaMetadata = (locale: Locale) =>
  sectionMetadata(locale, ANDROID_ROUTE, "androidBeta");

import type { MetadataRoute } from "next";
import { GUIDE_CHROMES, type GuideLocale } from "@/components/guides/chrome";
import {
  GUIDES_BY_LOCALE,
  guideLanguages,
  guidePath,
} from "@/components/guides/guides";
import { LOCALES } from "@/lib/i18n";
import {
  CALCULATOR_ROUTE,
  alternatesFor,
  localizedPath,
  ROUTES,
  SITE_URL,
  TRUST_ROUTES,
} from "@/lib/routes";

// The sitemap is a projection of local constants, so keeping it static avoids
// unnecessary server execution.
export const dynamic = "force-static";

const absolute = (path: string) => `${SITE_URL}${path === "/" ? "" : path}`;

/**
 * Site URLs, one per page and language, each listing its three siblings.
 * `metadataBase` does not apply here: sitemap alternates must be absolute URLs
 * or crawlers ignore them.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const localized = ROUTES.flatMap((route) =>
    LOCALES.map((locale) => {
      const { canonical, languages } = alternatesFor(locale, route);

      return {
        url: absolute(canonical),
        alternates: {
          languages: Object.fromEntries(
            Object.entries(languages).map(([code, path]) => [
              code,
              absolute(path),
            ]),
          ),
        },
      };
    }),
  );

  // Each guide lists only the translations that exist (see `guideLanguages`);
  // an alternate pointing at a missing page would void the whole group.
  const advice = (Object.keys(GUIDES_BY_LOCALE) as GuideLocale[]).flatMap(
    (locale) => [
      ...(GUIDES_BY_LOCALE[locale].length > 0
        ? [
            {
              url: absolute(
                localizedPath(locale, GUIDE_CHROMES[locale].sectionPath),
              ),
              lastModified: GUIDES_BY_LOCALE[locale]
                .map((guide) => guide.updatedAt)
                .reduce((latest, date) => (date > latest ? date : latest)),
            },
          ]
        : []),
      ...GUIDES_BY_LOCALE[locale].map((guide) => {
        const languages = guideLanguages(guide);
        return {
          url: absolute(guidePath(locale, guide.slug)),
          lastModified: guide.updatedAt,
          ...(languages
            ? {
                alternates: {
                  languages: Object.fromEntries(
                    Object.entries(languages).map(([code, path]) => [
                      code,
                      absolute(path),
                    ]),
                  ),
                },
              }
            : {}),
        };
      }),
    ],
  );

  const tools = [{ url: absolute(CALCULATOR_ROUTE) }];
  const trust = TRUST_ROUTES.map((route) => ({ url: absolute(route) }));

  return [...localized, ...trust, ...advice, ...tools];
}

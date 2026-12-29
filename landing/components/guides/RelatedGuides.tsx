import Link from "next/link";
import { CALCULATOR_LABEL_FR, CALCULATOR_ROUTE } from "@/lib/routes";
import { GUIDE_CHROMES, type GuideLocale } from "./chrome";
import { findGuide, guidePath } from "./guides";

export function RelatedGuides({
  locale,
  slugs,
  calculator = false,
}: {
  locale: GuideLocale;
  slugs: readonly string[];
  calculator?: boolean;
}) {
  const related = slugs.map((slug) => {
    const guide = findGuide(locale, slug);
    // Fails the build: a related link to a missing article would be a 404.
    if (!guide) throw new Error(`Guide missing from registry: ${slug}`);
    return guide;
  });

  return (
    <>
      <h2>{GUIDE_CHROMES[locale].relatedHeading}</h2>
      <ul>
        {related.map((guide) => (
          <li key={guide.slug}>
            <Link href={guidePath(locale, guide.slug)}>{guide.title}</Link>
          </li>
        ))}
        {calculator ? (
          <li>
            <Link href={CALCULATOR_ROUTE}>{CALCULATOR_LABEL_FR}</Link>
          </li>
        ) : null}
      </ul>
    </>
  );
}

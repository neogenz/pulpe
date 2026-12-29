import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleLayout } from "./ArticleLayout";
import { ARTICLES } from "./articles";
import type { GuideLocale } from "./chrome";
import { type Article, findGuide, guideMetadata } from "./guides";
import { RelatedGuides } from "./RelatedGuides";

function requireGuide(locale: GuideLocale, slug: string) {
  return findGuide(locale, slug) ?? notFound();
}

export function guidePageMetadata(
  locale: GuideLocale,
  slug: string,
): Promise<Metadata> {
  return guideMetadata(requireGuide(locale, slug), locale);
}

export function GuidePage({
  locale,
  slug,
}: {
  locale: GuideLocale;
  slug: string;
}) {
  const guide = requireGuide(locale, slug);
  // `requireGuide` proved the slug is one of the registry, which `ARTICLES` covers.
  const article = (ARTICLES[locale] as Record<string, Article>)[guide.slug];

  return (
    <ArticleLayout
      locale={locale}
      guide={guide}
      faq={article.faq}
      cta={article.cta}
    >
      {article.body}
      {article.related && (
        <RelatedGuides
          locale={locale}
          slugs={article.related}
          calculator={article.calculator}
        />
      )}
    </ArticleLayout>
  );
}

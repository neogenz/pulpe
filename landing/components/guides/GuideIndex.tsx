import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui";
import { Footer, Header } from "@/components/sections";
import { getDictionary } from "@/content/dictionary";
import { socialMetadata } from "@/lib/metadata";
import { localizedPath } from "@/lib/routes";
import { GUIDE_CHROMES, type GuideLocale } from "./chrome";
import { GUIDES_BY_LOCALE, guidePath } from "./guides";

export interface GuideIndexCopy {
  title: string;
  description: string;
  intro: string;
  /** A tool shown above the articles, such as the French calculator. */
  tool?: { href: string; eyebrow: string; title: string; text: string };
}

export async function guideIndexMetadata(
  locale: GuideLocale,
  copy: GuideIndexCopy,
): Promise<Metadata> {
  const path = localizedPath(locale, GUIDE_CHROMES[locale].sectionPath);
  const { site } = await getDictionary(locale);
  return {
    title: copy.title,
    description: copy.description,
    alternates: { canonical: path },
    ...socialMetadata({
      locale,
      path,
      title: `${copy.title} | Pulpe`,
      description: copy.description,
      imageAlt: site.socialImageAlt,
      type: "website",
      alternateLocale: [...(GUIDE_CHROMES[locale].alternateLocale ?? [])],
    }),
  };
}

export async function GuideIndex({
  locale,
  copy,
}: {
  locale: GuideLocale;
  copy: GuideIndexCopy;
}) {
  const dict = await getDictionary(locale);
  const chrome = GUIDE_CHROMES[locale];
  const guides = [...GUIDES_BY_LOCALE[locale]].sort((first, second) =>
    second.updatedAt.localeCompare(first.updatedAt),
  );

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-4 focus-visible:top-4 focus-visible:z-[60] focus-visible:rounded-lg focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-on-primary"
      >
        {dict.common.skipToContent}
      </a>

      <Header dict={dict.header} locale={locale} />

      <main id="main-content" tabIndex={-1} className="pt-32 pb-16 md:pb-24">
        <Container>
          <div className="mx-auto max-w-3xl">
            <header>
              <h1 className="text-4xl font-bold leading-[1.12] tracking-[-0.035em] text-text sm:text-5xl">
                {copy.title}
              </h1>
              <p className="pretty mt-4 max-w-2xl text-lg leading-relaxed text-text-secondary">
                {copy.intro}
              </p>
            </header>

            <div className="mt-10 space-y-4">
              {copy.tool ? (
                <Link
                  href={copy.tool.href}
                  className="block rounded-[var(--radius-large)] border border-primary/20 bg-surface-alt p-6 transition-[border-color,transform] hover:-translate-y-0.5 hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none sm:p-8"
                >
                  <p className="text-sm font-semibold text-primary">
                    {copy.tool.eyebrow}
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold leading-tight tracking-[-0.025em] text-text">
                    {copy.tool.title}
                  </h2>
                  <p className="mt-3 max-w-2xl leading-relaxed text-text-secondary">
                    {copy.tool.text}
                  </p>
                </Link>
              ) : null}
              {guides.map((guide) => (
                <Link
                  key={guide.slug}
                  href={guidePath(locale, guide.slug)}
                  className="block rounded-[var(--radius-large)] border border-text/10 bg-surface p-6 transition-[border-color,transform] hover:-translate-y-0.5 hover:border-primary/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transform-none motion-reduce:transition-none sm:p-8"
                >
                  <h2 className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-text">
                    {guide.title}
                  </h2>
                  <p className="mt-3 max-w-2xl leading-relaxed text-text-secondary">
                    {guide.description}
                  </p>
                  <p className="mt-4 text-sm text-text-secondary">
                    {chrome.readingTime(guide.readingMinutes)}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </Container>
      </main>

      <Footer
        dict={dict.footer}
        language={dict.language}
        locale={locale}
        route={null}
      />
    </>
  );
}

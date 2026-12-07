import Link from "next/link";
import { AccordionItem, Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";
import { localizedPath } from "@/lib/routes";

// Le prix est la question qui décide, donc sa réponse est ouverte : les
// autres lignes repliées juste avant le CTA final se lisent comme un mur.
// C'est une décision de mise en page, valable dans les quatre langues, donc
// c'est un rang dans la liste et non une clé du catalogue.
const OPEN_BY_DEFAULT_INDEX = 2;

export function FAQ({
  dict,
  locale,
}: {
  dict: Dictionary["home"]["faq"];
  locale: Locale;
}) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: dict.items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return (
    <Section id="faq">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <h2 className="text-4xl font-bold leading-[1.05] tracking-[-0.035em] sm:text-5xl">
            {dict.heading}
          </h2>
          <p className="pretty mt-5 leading-relaxed text-text-secondary">
            {dict.moreLead}
            <Link
              href={localizedPath(locale, "/support")}
              className="font-semibold text-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {dict.moreLink}
            </Link>
          </p>
        </div>
        <div className="space-y-3 lg:col-span-8">
          {dict.items.map((item, index) => (
            <AccordionItem
              key={item.question}
              question={item.question}
              answer={item.answer}
              defaultOpen={index === OPEN_BY_DEFAULT_INDEX}
            />
          ))}
        </div>
      </div>
    </Section>
  );
}

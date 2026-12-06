import { ArrowRight } from "lucide-react";
import { Button, Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";
import { ASSISTANT_ROUTE, localizedPath } from "@/lib/routes";

export function Assistants({
  dict,
  locale,
}: {
  dict: Dictionary["assistant"];
  locale: Locale;
}) {
  const { promo } = dict;
  return (
    <Section id="assistants" aria-labelledby="assistants-heading">
      <div className="grid items-center gap-10 rounded-[var(--radius-large)] bg-surface p-7 outline outline-1 -outline-offset-1 outline-black/[0.08] sm:p-10 lg:grid-cols-2 lg:gap-16 lg:p-12">
        <div>
          <p className="inline-flex rounded-full bg-surface-alt px-3 py-1 text-xs font-semibold text-primary">
            {promo.status}
          </p>
          <h2
            id="assistants-heading"
            className="balance mt-4 text-4xl font-bold leading-[1.08] tracking-[-0.035em] sm:text-5xl"
          >
            {promo.heading}
          </h2>
          <p className="pretty mt-5 text-lg leading-relaxed text-text-secondary">
            {promo.intro}
          </p>
          <p className="pretty mt-5 leading-relaxed text-text-secondary">
            {dict.dataSharing}
          </p>
          <Button
            href={localizedPath(locale, ASSISTANT_ROUTE)}
            variant="secondary"
            className="mt-7 gap-2"
          >
            {promo.cta}
            <ArrowRight aria-hidden="true" size={18} />
          </Button>
        </div>
        <div className="rounded-[var(--radius-large)] bg-surface-alt p-6 sm:p-8">
          <h3 className="text-sm font-semibold text-primary">
            {promo.examplesTitle}
          </h3>
          {/* Asked the way they would be typed into the assistant, so the
              examples read as a conversation rather than a feature list. */}
          <ul className="mt-5 flex flex-col gap-3">
            {promo.examples.map((example) => (
              <li
                key={example}
                className="pretty max-w-[85%] self-end rounded-[18px] rounded-br-md bg-primary px-4 py-3 leading-relaxed text-white"
              >
                <q>{example}</q>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm leading-relaxed text-text-secondary">
            {promo.availability}
          </p>
        </div>
      </div>
    </Section>
  );
}

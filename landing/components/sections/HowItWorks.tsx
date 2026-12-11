import { Container } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";

export function HowItWorks({
  dict,
}: {
  dict: Dictionary["home"]["howItWorks"];
}) {
  return (
    <section id="how-it-works">
      <Container>
        <h2 className="text-center text-[clamp(1.5rem,3vw,2.25rem)] font-bold leading-[1.12] tracking-[-0.035em]">
          {dict.heading}
        </h2>
        <ol className="mx-auto mt-5 max-w-xl divide-y divide-text/10 border-t border-text/10 lg:mt-9 lg:grid lg:max-w-none lg:grid-cols-3 lg:gap-8 lg:divide-none lg:border-t-0">
          {dict.steps.map((step, index) => (
            <li
              key={step.title}
              className="flex items-start gap-3 py-4 lg:py-0"
            >
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-white"
              >
                {index + 1}
              </span>
              <div className="pt-0.5">
                <h3 className="font-semibold tracking-[-0.015em] lg:text-lg">
                  {step.title}
                </h3>
                <p className="pretty mt-1 text-[0.9375rem] leading-relaxed text-text-secondary lg:text-base">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

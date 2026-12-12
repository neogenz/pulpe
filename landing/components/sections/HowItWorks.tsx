import Image from "next/image";
import { Container } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";

export function HowItWorks({
  dict,
}: {
  dict: Dictionary["home"]["howItWorks"];
}) {
  return (
    <section id="how-it-works">
      <Container className="grid justify-center gap-y-6 md:grid-cols-[minmax(0,28rem)_16rem] md:grid-rows-[1fr_auto_1fr] md:gap-x-12 lg:gap-x-24">
        <h2 className="text-center text-[clamp(1.5rem,3vw,2.25rem)] font-bold leading-[1.12] tracking-[-0.035em] md:self-end md:text-left">
          {dict.heading}
        </h2>
        <Image
          src="/screenshots/ios-accueil.webp"
          alt={dict.screenAlt}
          width={540}
          height={1174}
          className="w-60 max-w-[clamp(13rem,30svh,15rem)] justify-self-center rounded-[2.25rem] ring-4 ring-text shadow-screenshot md:col-start-2 md:row-span-3 md:row-start-1 md:w-full md:max-w-none"
        />
        <ol className="max-w-md divide-y divide-text/10 border-t border-text/10 md:row-start-2">
          {dict.steps.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3 py-4">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-white"
              >
                {index + 1}
              </span>
              <div className="pt-0.5">
                <h3 className="font-semibold tracking-[-0.015em] lg:text-lg">
                  {index === 2 ? (
                    <mark className="marker-highlight">{step.title}</mark>
                  ) : (
                    step.title
                  )}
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

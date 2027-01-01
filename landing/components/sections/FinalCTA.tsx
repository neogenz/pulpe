import { ArrowNote, Button, Container, SignupCta } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl } from "@/lib/config";
import type { Locale } from "@/lib/i18n";

export function FinalCTA({
  dict,
  appStoreLabel,
  playStoreLabel,
  locale,
}: {
  dict: Dictionary["home"]["finalCta"];
  appStoreLabel: string;
  playStoreLabel: string;
  locale: Locale;
}) {
  return (
    <section id="final-cta" className="py-24 sm:py-28 lg:py-36">
      <Container>
        <div className="final-cta-card mx-auto max-w-6xl rounded-[32px] px-5 py-16 text-center outline outline-1 -outline-offset-1 outline-text/[0.08] sm:px-12 sm:py-24">
          <h2 className="text-[clamp(2.4rem,5.5vw,4.5rem)] font-bold leading-[1.12] tracking-[-0.04em] text-text">
            {dict.heading}
          </h2>
          {/* La promesse de sécurité était la seule des trois à rester une
              affirmation nue, et sa version détaillée dormait repliée dans la
              FAQ, une section plus haut. Ici elle nomme ce qu'elle protège et
              ce qu'elle interdit : c'est le moment où on décide de confier son
              salaire au projet du soir de quelqu'un d'autre. */}
          <p className="mx-auto mt-7 max-w-2xl text-lg leading-relaxed text-text/80 sm:text-xl">
            {dict.body}
          </p>
          <div className="relative mt-32 inline-block md:mt-28">
            {/* The chevron's vertex sits 10px above its own box, so a positive
                gap here left it pointing at empty canvas: the negative margin
                is what lands it on the button's top edge. */}
            <ArrowNote
              label={dict.arrowNote}
              className="absolute bottom-full left-1/2 -mb-2.5 -translate-x-1/2 md:-mb-10 md:left-auto md:right-0 md:translate-x-38"
            />
            <SignupCta
              locale={locale}
              utmContent="final_cta_commencer"
              ctaName="commencer_gratuitement"
              ctaLocation="final_cta"
              label={dict.cta}
              appStoreLabel={appStoreLabel}
              playStoreLabel={playStoreLabel}
            />
          </div>
          <div className="mt-4">
            <Button
              variant="ghost"
              href={angularUrl("/welcome", "final_cta_demo", locale)}
              data-cta-name="essayer_demo"
              data-cta-location="final_cta"
              data-cta-destination="/welcome"
            >
              {dict.demoCta}
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}

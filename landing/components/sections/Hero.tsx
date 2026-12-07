import { AndroidBetaBanner } from "@/components/android/AndroidBetaBanner";
import { Button, SignupCta, YearBoard } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl } from "@/lib/config";
import type { Locale } from "@/lib/i18n";

export function Hero({
  dict,
  yearBoardDict,
  androidBetaDict,
  appStoreLabel,
  locale,
}: {
  dict: Dictionary["home"]["hero"];
  yearBoardDict: Dictionary["home"]["yearBoard"];
  androidBetaDict: Dictionary["androidBeta"]["banner"];
  appStoreLabel: string;
  locale: Locale;
}) {
  return (
    <section
      id="hero"
      className="hero-mesh relative overflow-hidden pb-12 pt-[calc(9rem+env(safe-area-inset-top))] md:pb-28 md:pt-[calc(10rem+env(safe-area-inset-top))] lg:pb-20 lg:pt-[calc(8rem+env(safe-area-inset-top))]"
    >
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 md:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl text-center">
          <AndroidBetaBanner dict={androidBetaDict} locale={locale} />
          <h1 className="mx-auto max-w-5xl text-[clamp(2.75rem,5.6vw,5rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text">
            {dict.headlineLead}
            <mark className="marker-highlight marker-highlight-strong">
              {dict.headlineHighlight}
            </mark>
          </h1>
          <p className="pretty mx-auto mt-7 max-w-3xl text-lg leading-relaxed text-text-secondary md:text-xl">
            {dict.subheadLead}
            <strong className="font-semibold text-text">
              {dict.subheadEmphasis}
            </strong>
            {dict.subheadTail}
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <SignupCta
              locale={locale}
              utmContent="hero_commencer"
              glow
              ctaName="commencer"
              ctaLocation="hero"
              label={dict.cta}
              appStoreLabel={appStoreLabel}
            />
            {/* La démo répond au visiteur qui veut voir avant de s'inscrire.
                Elle reste secondaire : une capsule claire à côté du seul CTA vert. */}
            <Button
              variant="secondary"
              href={angularUrl("/welcome", "hero_demo", locale)}
              data-cta-name="essayer_demo"
              data-cta-location="hero"
              data-cta-destination="/welcome"
            >
              {dict.demoCta}
            </Button>
          </div>
          <p className="mt-4 text-center text-sm text-text-secondary">
            {dict.reassurance}
          </p>
        </div>

        {/* The year board is the proof: on a 900px-tall laptop its summary
            and the first months have to clear the fold, so lg trades hero air
            for that. */}
        <div className="mx-auto mt-14 max-w-5xl md:mt-18 lg:mt-10">
          <YearBoard dict={yearBoardDict} locale={locale} />
        </div>
      </div>
    </section>
  );
}

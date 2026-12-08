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
      className="hero-mesh relative overflow-hidden pb-10 pt-[calc(7.5rem+env(safe-area-inset-top))] md:pt-[calc(9rem+env(safe-area-inset-top))] lg:pb-15 lg:pt-[calc(8rem+env(safe-area-inset-top))]"
    >
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 md:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          <AndroidBetaBanner dict={androidBetaDict} locale={locale} />
          <h1 className="balance mx-auto max-w-4xl text-[clamp(2.2rem,4.4vw,3.75rem)] font-extrabold leading-[1.06] tracking-[-0.035em] text-text">
            {dict.headlineLead}
            <mark className="marker-highlight marker-highlight-strong">
              {dict.headlineHighlight}
            </mark>
          </h1>
          <p className="pretty mx-auto mt-5 max-w-2xl text-base leading-relaxed text-text-secondary md:text-lg">
            {dict.subheadLead}
            <strong className="font-semibold text-text">
              {dict.subheadEmphasis}
            </strong>
            {dict.subheadTail}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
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
          <p className="balance mt-4 text-sm text-text-secondary">
            {dict.reassurance}
          </p>
        </div>

        <div className="mt-10 md:mt-14">
          <YearBoard dict={yearBoardDict} locale={locale} />
        </div>
      </div>
    </section>
  );
}

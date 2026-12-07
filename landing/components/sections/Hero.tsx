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
      className="hero-mesh relative overflow-hidden pb-6 pt-[calc(7rem+env(safe-area-inset-top))] md:pt-[calc(9rem+env(safe-area-inset-top))] lg:pb-8 lg:pt-[calc(7.5rem+env(safe-area-inset-top))]"
    >
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 md:px-6 lg:px-8">
        <AndroidBetaBanner dict={androidBetaDict} locale={locale} />
        {/* The promise on the left and the way in on the right keep the copy
            to one band, so the year board below owns the first screen. */}
        <div className="grid gap-7 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end lg:gap-14">
          <h1 className="text-[clamp(2.35rem,5vw,4.5rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text">
            {dict.headlineLead}
            <mark className="marker-highlight marker-highlight-strong">
              {dict.headlineHighlight}
            </mark>
          </h1>
          <div>
            <p className="pretty leading-relaxed text-text-secondary md:text-lg">
              {dict.subheadLead}
              <strong className="font-semibold text-text">
                {dict.subheadEmphasis}
              </strong>
              {dict.subheadTail}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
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
            <p className="mt-4 text-sm text-text-secondary">
              {dict.reassurance}
            </p>
          </div>
        </div>

        <div className="mt-10 md:mt-14 lg:mt-12">
          <YearBoard dict={yearBoardDict} locale={locale} />
        </div>
      </div>
    </section>
  );
}

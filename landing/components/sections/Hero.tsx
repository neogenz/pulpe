import type { CSSProperties } from "react";
import { AndroidBetaBanner } from "@/components/android/AndroidBetaBanner";
import { Button, SignupCta, YearBoard } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl, HERO_CTA_ID } from "@/lib/config";
import { currentSeason, HERO_TRAILS, labelSpots } from "@/lib/heroSeason";
import type { Locale } from "@/lib/i18n";
import { HeroMountain } from "./HeroMountain";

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
  // Chosen when the page is rendered, so the visitor never sees one picture
  // swapped for another; the home pages are rendered again every hour.
  const season = currentSeason();
  const trail = HERO_TRAILS[season];

  return (
    <section
      id="hero"
      className="hero-mesh relative overflow-hidden pb-10 lg:pb-15"
    >
      <div
        className="hero-sky relative isolate pt-[calc(7.5rem+env(safe-area-inset-top))] md:pt-[calc(9rem+env(safe-area-inset-top))] lg:pt-[calc(7rem+env(safe-area-inset-top))]"
        style={{ "--summit": (trail.pm * 1536) / 864 } as CSSProperties}
      >
        <div
          id="hero-copy"
          className="relative z-2 mx-auto w-full max-w-6xl px-4 md:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-4xl text-center">
            <AndroidBetaBanner dict={androidBetaDict} locale={locale} />
            <h1 className="balance text-[clamp(2.2rem,4.4vw,3.5rem)] font-extrabold leading-[1.06] tracking-[-0.035em] text-text">
              {dict.headlineLead}
              <mark className="marker-highlight marker-highlight-strong">
                {dict.headlineHighlight}
              </mark>
            </h1>
            <p className="pretty mx-auto mt-4 max-w-2xl text-base leading-relaxed text-text-secondary md:text-lg">
              {dict.subheadLead}
              <strong className="font-semibold text-text">
                {dict.subheadEmphasis}
              </strong>
              {dict.subheadTail}
            </p>
            <div
              id={HERO_CTA_ID}
              className="mt-6 flex flex-wrap items-center justify-center gap-3"
            >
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
        </div>
        <HeroMountain
          season={season}
          trail={{
            wide: {
              ink: trail.wide.ink,
              line: `M${trail.wide.centreline.join("L")}`,
              pins: labelSpots(season, "wide"),
            },
            phone: {
              ink: trail.phone.ink,
              line: `M${trail.phone.centreline.join("L")}`,
              pins: labelSpots(season, "phone"),
            },
          }}
          dict={dict}
          yearBoardDict={yearBoardDict}
          locale={locale}
        />
      </div>

      <div className="relative mx-auto mt-10 w-full max-w-6xl px-4 md:mt-14 md:px-6 lg:mt-8 lg:px-8">
        <YearBoard dict={yearBoardDict} locale={locale} />
      </div>
    </section>
  );
}

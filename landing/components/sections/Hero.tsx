import type { CSSProperties } from "react";
import { AndroidBetaBanner } from "@/components/android/AndroidBetaBanner";
import { Button, SignupCta, YearBoard } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl, HERO_CTA_ID } from "@/lib/config";
import { currentSeason, HERO_TRAILS, labelSpots } from "@/lib/heroSeason";
import type { Locale } from "@/lib/i18n";
import { HeroMountain } from "./HeroMountain";

// On a phone both buttons share one row, so the picture below starts on the
// first screen.
const PHONE_BUTTON =
  "max-[561px]:flex-auto max-[561px]:whitespace-nowrap max-[561px]:px-3 max-[561px]:text-sm";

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
      className="hero-mesh relative overflow-clip pb-10 lg:pb-15"
    >
      <div
        className="hero-sky relative isolate [--intro-top:calc(4.875rem+env(safe-area-inset-top))] md:[--intro-top:calc(9rem+env(safe-area-inset-top))] lg:[--intro-top:calc(7rem+env(safe-area-inset-top))]"
        style={{ "--summit": (trail.pm * 1536) / 864 } as CSSProperties}
      >
        <div className="relative z-2 flow-root px-4 md:px-6">
          <AndroidBetaBanner dict={androidBetaDict} locale={locale} />
        </div>
        <div className="hero-horizon relative z-2">
          <div
            id="hero-copy"
            className="relative mx-auto w-full max-w-6xl px-4 md:px-6 lg:px-8"
          >
            {/* Watching the whole introduction catches jumps past buttons that start below the screen. */}
            <div id={HERO_CTA_ID} className="mx-auto max-w-4xl text-center">
              <h1 className="text-[clamp(2rem,4.6vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em] text-text">
                {dict.headline}
              </h1>
              <p className="pretty mx-auto mt-3.5 max-w-[560px] lg:max-w-3xl text-[clamp(1rem,1.5vw,1.2rem)] leading-[1.55] text-text-secondary">
                {dict.subhead}
              </p>
              <div
                id="hero-actions"
                className="mt-[clamp(18px,2.4vw,28px)] flex flex-wrap items-center justify-center gap-2.5"
              >
                <SignupCta
                  locale={locale}
                  utmContent="hero_commencer"
                  glow
                  ctaName="commencer"
                  ctaLocation="hero"
                  label={
                    <>
                      <span className="max-[561px]:hidden">{dict.cta}</span>
                      <span className="min-[561px]:hidden">
                        {dict.ctaShort}
                      </span>
                    </>
                  }
                  appStoreLabel={
                    <>
                      <span className="max-[561px]:hidden">
                        {appStoreLabel}
                      </span>
                      <span className="min-[561px]:hidden">
                        {dict.appStoreCtaShort}
                      </span>
                    </>
                  }
                  className={PHONE_BUTTON}
                />
                {/* La démo répond au visiteur qui veut voir avant de s'inscrire.
                Elle reste secondaire : une capsule claire à côté du seul CTA vert. */}
                <Button
                  variant="secondary"
                  className={PHONE_BUTTON}
                  href={angularUrl("/welcome", "hero_demo", locale)}
                  data-cta-name="essayer_demo"
                  data-cta-location="hero"
                  data-cta-destination="/welcome"
                >
                  {dict.demoCta}
                </Button>
              </div>
            </div>
            <p className="balance mt-3 text-center text-[13px] text-text-secondary">
              {dict.reassurance}
            </p>
          </div>
        </div>
        <div className="hero-cover" aria-hidden="true" />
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
              foreground: trail.phone.foreground,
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

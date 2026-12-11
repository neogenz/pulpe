import { Container, MarkerDraw, SignupCta, StickyCTA } from "@/components/ui";
import {
  Header,
  Hero,
  HowItWorks,
  Testimonials,
  Platforms,
  WhyFree,
  Footer,
} from "@/components/sections";
import type { Dictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";

export function Home({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const home = dict.home;

  return (
    <div className="bg-background">
      <a
        href="#main-content"
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-4 focus-visible:left-4 focus-visible:z-[60] focus-visible:bg-primary focus-visible:text-white focus-visible:px-4 focus-visible:py-2 focus-visible:rounded-lg"
      >
        {dict.common.skipToContent}
      </a>

      <Header dict={dict.header} locale={locale} home />

      <main id="main-content" tabIndex={-1}>
        <Hero
          dict={home.hero}
          yearBoardDict={home.yearBoard}
          androidBetaDict={dict.androidBeta.banner}
          appStoreLabel={dict.common.appStoreCta}
          locale={locale}
        />
        <Testimonials dict={home.testimonials} />
        <HowItWorks dict={home.howItWorks} />
        <WhyFree dict={home.whyFree} />
        <section id="final-cta" className="pb-12 lg:pb-20">
          <Container>
            <div className="rounded-3xl bg-primary px-5 py-9 text-center text-white sm:rounded-[32px] sm:py-14 lg:py-16">
              <h2 className="mx-auto max-w-[34ch] text-[clamp(1.5rem,3.6vw,2.75rem)] font-bold leading-[1.12] tracking-[-0.035em]">
                {home.closing.heading}{" "}
                <span className="sm:block">{home.closing.result}</span>
              </h2>
              <SignupCta
                locale={locale}
                utmContent="final_cta_commencer"
                ctaName="commencer_gratuitement"
                ctaLocation="final_cta"
                label={home.hero.ctaShort}
                appStoreLabel={home.hero.appStoreCtaShort}
                variant="inverse"
                className="focus-on-dark mt-6 w-full sm:w-auto sm:min-w-64"
              />
              <p className="mt-3 text-sm text-white/90">{home.closing.note}</p>
            </div>
          </Container>
        </section>
      </main>

      <Footer
        dict={dict.footer}
        language={dict.language}
        locale={locale}
        route="/"
      >
        <Platforms dict={home.platforms} locale={locale} />
      </Footer>
      <MarkerDraw />
      <StickyCTA
        label={home.stickyCta}
        appStoreLabel={dict.common.appStoreCta}
        locale={locale}
      />
    </div>
  );
}

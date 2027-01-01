import { PageShell } from "@/components/PageShell";
import { Container, MarkerDraw, SignupCta, StickyCTA } from "@/components/ui";
import {
  Hero,
  HowItWorks,
  Testimonials,
  Platforms,
  WhyFree,
} from "@/components/sections";
import { getDictionary } from "@/content/dictionary";
import type { Locale } from "@/lib/i18n";

export async function Home({ locale }: { locale: Locale }) {
  const dict = await getDictionary(locale);
  const home = dict.home;

  return (
    <div className="bg-background">
      <PageShell
        locale={locale}
        route="/"
        home
        footerLinks={<Platforms dict={home.platforms} locale={locale} />}
      >
        <Hero
          dict={home.hero}
          yearBoardDict={home.yearBoard}
          appStoreLabel={dict.common.appStoreCta}
          playStoreLabel={dict.common.playStoreCta}
          locale={locale}
        />
        <Testimonials dict={home.testimonials} />
        <HowItWorks dict={home.howItWorks} />
        <WhyFree dict={home.whyFree} />
        <section id="final-cta" className="pb-12 lg:pb-20">
          <Container>
            <div className="rounded-3xl bg-panel px-5 py-9 text-center text-on-panel sm:rounded-[32px] sm:py-14 lg:py-16">
              <h2 className="mx-auto max-w-[34ch] text-[clamp(1.5rem,3.6vw,2.75rem)] font-bold leading-[1.12] tracking-[-0.035em]">
                {home.closing.heading}
              </h2>
              <SignupCta
                locale={locale}
                utmContent="final_cta_commencer"
                ctaName="commencer_gratuitement"
                ctaLocation="final_cta"
                label={home.hero.ctaShort}
                appStoreLabel={home.hero.downloadCtaShort}
                playStoreLabel={home.hero.downloadCtaShort}
                variant="inverse"
                className="focus-on-dark mt-6 w-full sm:w-auto sm:min-w-64"
              />
              <p className="mt-3 text-sm text-on-panel/90">
                {home.closing.note}
              </p>
            </div>
          </Container>
        </section>
      </PageShell>
      <MarkerDraw />
      <StickyCTA
        label={home.stickyCta}
        appStoreLabel={dict.common.appStoreCta}
        playStoreLabel={dict.common.playStoreCta}
        locale={locale}
      />
    </div>
  );
}

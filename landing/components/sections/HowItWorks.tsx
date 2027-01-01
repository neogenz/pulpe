import Image from "next/image";
import { Container } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";

const PHONE_FRAME =
  "w-60 max-w-[clamp(13rem,30svh,15rem)] rounded-[2.25rem] ring-2 ring-text/55 shadow-screenshot md:w-full md:max-w-none";

// The apps follow the system theme, and so do their pictures. Both stay
// lazy, so the browser downloads only the one on screen.
function ThemedImage({
  darkSrc,
  alt,
  className,
  ...props
}: {
  src: string;
  darkSrc: string;
  alt: string;
  width: number;
  height: number;
  className: string;
}) {
  return (
    <>
      <Image
        {...props}
        alt={alt}
        className={`block dark:hidden ${className}`}
      />
      <Image
        {...props}
        alt={alt}
        src={darkSrc}
        className={`hidden dark:block ${className}`}
      />
    </>
  );
}

// An iPhone shows the app its sign-up button opens. Everywhere else shows the
// web app, Android phones included: the Android app has no light and dark pair
// of pictures yet.
export function HowItWorks({
  dict,
}: {
  dict: Dictionary["home"]["howItWorks"];
}) {
  return (
    <section id="how-it-works">
      <Container className="grid justify-center gap-y-6 md:grid-cols-[minmax(0,28rem)_16rem] md:items-center md:gap-x-12 lg:gap-x-24 lg:not-ios:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:not-ios:gap-x-16">
        <div className="max-w-md">
          <h2 className="text-center text-[clamp(1.5rem,3vw,2.25rem)] font-bold leading-[1.12] tracking-[-0.035em] md:text-left">
            {dict.heading}
          </h2>
          <ol className="mt-6 divide-y divide-text/10 border-t border-text/10">
            {dict.steps.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3 py-4">
                <span
                  aria-hidden="true"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary"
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
        </div>
        <figure className="grid justify-items-center gap-4">
          <figcaption className="text-center text-sm text-text-secondary">
            <span className="not-ios:hidden">{dict.screenCaption}</span>
            <span className="ios:hidden lg:hidden">{dict.webPhoneCaption}</span>
            <span className="hidden lg:not-ios:inline">
              {dict.webScreenCaption}
            </span>
          </figcaption>
          <div className="contents not-ios:hidden">
            <ThemedImage
              src="/screenshots/ios-accueil.webp"
              darkSrc="/screenshots/ios-accueil-sombre.webp"
              alt={dict.screenAlt}
              width={540}
              height={1174}
              className={PHONE_FRAME}
            />
          </div>
          <div className="contents ios:hidden lg:hidden">
            <ThemedImage
              src="/screenshots/web-accueil-mobile.webp"
              darkSrc="/screenshots/web-accueil-mobile-sombre.webp"
              alt={dict.webScreenAlt}
              width={540}
              height={1169}
              className={PHONE_FRAME}
            />
          </div>
          {/* The iPhone hangs below the window, over the list of entries,
            and leaves the amount left to spend in view. */}
          <div className="relative hidden w-full pb-12 lg:not-ios:block">
            <div className="overflow-hidden rounded-xl bg-surface shadow-screenshot ring-2 ring-text/55">
              <div
                aria-hidden="true"
                className="relative flex h-8 items-center gap-1.5 border-b border-text/55 bg-background px-3"
              >
                <i className="size-2.5 rounded-full bg-text/15" />
                <i className="size-2.5 rounded-full bg-text/15" />
                <i className="size-2.5 rounded-full bg-text/15" />
                <span className="absolute left-1/2 -translate-x-1/2 rounded-full bg-surface px-3 py-0.5 text-xs text-text-secondary">
                  app.pulpe.app
                </span>
              </div>
              <ThemedImage
                src="/screenshots/web-accueil.webp"
                darkSrc="/screenshots/web-accueil-sombre.webp"
                alt={dict.webScreenAlt}
                width={1600}
                height={1000}
                className="w-full"
              />
            </div>
            <ThemedImage
              src="/screenshots/ios-accueil.webp"
              darkSrc="/screenshots/ios-accueil-sombre.webp"
              alt={dict.screenAlt}
              width={540}
              height={1174}
              className="absolute -right-4 bottom-0 w-[30%] rounded-[1.5rem] shadow-screenshot ring-2 ring-text/55"
            />
          </div>
        </figure>
      </Container>
    </section>
  );
}

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Globe, MessagesSquare, Smartphone } from "lucide-react";
import { Badge, Button, Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { angularUrl, IOS_APP_URL } from "@/lib/config";
import type { Locale } from "@/lib/i18n";
import { ANDROID_ROUTE, ASSISTANT_ROUTE, localizedPath } from "@/lib/routes";

function AppleLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
    </svg>
  );
}

export function Platforms({
  dict,
  assistantDict,
  locale,
}: {
  dict: Dictionary["home"]["platforms"];
  assistantDict: Dictionary["assistant"]["promo"];
  locale: Locale;
}) {
  return (
    <Section id="platforms">
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="text-4xl font-bold leading-[1.05] tracking-[-0.035em] sm:text-5xl">
          {dict.heading}
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-lg text-text-secondary">
          {dict.intro}
        </p>
      </div>

      <div className="mt-14 grid items-center gap-10 overflow-hidden rounded-[32px] bg-[radial-gradient(60%_70%_at_85%_100%,#0b8a34,transparent_60%),radial-gradient(60%_80%_at_0%_100%,#00451a,transparent_70%)] bg-primary p-7 pb-0 text-white sm:p-12 sm:pb-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14 lg:p-16 lg:pb-0">
        <div className="lg:pb-16">
          <div className="flex items-center gap-4">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/12">
              <AppleLogo className="size-7" />
            </span>
            <span className="rounded-full bg-white/12 px-3 py-1 text-sm font-medium">
              {dict.ios.badge}
            </span>
          </div>
          <h3 className="mt-8 text-3xl font-semibold tracking-[-0.03em]">
            {dict.ios.title}
          </h3>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/90">
            {dict.ios.text}
          </p>
          <a
            href={IOS_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-flex w-fit rounded-xl transition-opacity duration-200 hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary motion-reduce:transition-none"
            aria-label={dict.ios.storeAriaLabel}
            data-cta-name="download_app_store"
            data-cta-location="platforms"
            data-cta-destination={IOS_APP_URL}
          >
            <img
              src="/app-store-badge.svg"
              alt={dict.ios.storeBadgeAlt}
              width={156}
              height={52}
              loading="lazy"
            />
          </a>
        </div>
        {/* A real capture from a QA account mid-December, cropped by the band's
            bottom edge so the phone reads as rising out of it. */}
        <div className="mx-auto h-[26rem] w-64 overflow-hidden rounded-t-[44px] bg-[#0d0f0c] p-2.5 pb-0 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.55)] ring-2 ring-white/12 sm:h-[30rem] sm:w-72">
          <Image
            src="/screenshots/ios-accueil.webp"
            alt={dict.ios.screenAlt}
            width={540}
            height={1174}
            sizes="(min-width: 640px) 268px, 236px"
            className="w-full rounded-t-[35px]"
          />
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col rounded-[var(--radius-large)] bg-surface p-7 outline outline-1 -outline-offset-1 outline-black/[0.08] sm:p-8">
          <Globe className="size-7 text-primary" strokeWidth={1.7} />
          <h3 className="mt-5 text-2xl font-semibold tracking-[-0.025em]">
            {dict.web.title}
          </h3>
          <p className="mt-3 leading-relaxed text-text-secondary">
            {dict.web.text}
          </p>
          <div className="mt-auto pt-6">
            <Button
              href={angularUrl("/welcome", "platforms_ouvrir", locale)}
              variant="secondary"
              className="w-fit"
              data-cta-name="ouvrir_navigateur"
              data-cta-location="platforms"
              data-cta-destination="/welcome"
            >
              {dict.web.cta}
            </Button>
          </div>
        </div>

        <div className="flex flex-col rounded-[var(--radius-large)] bg-surface p-7 outline outline-1 -outline-offset-1 outline-black/[0.08] sm:p-8">
          <Smartphone className="size-7 text-primary" strokeWidth={1.7} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <h3 className="text-2xl font-semibold tracking-[-0.025em]">
              {dict.android.title}
            </h3>
            <Badge>{dict.android.badge}</Badge>
          </div>
          <p className="mt-3 leading-relaxed text-text-secondary">
            {dict.android.text}
          </p>
          <Link
            href={localizedPath(locale, ANDROID_ROUTE)}
            className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 font-semibold text-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            data-cta-name="rejoindre_beta_android"
            data-cta-location="platforms"
            data-cta-destination={ANDROID_ROUTE}
          >
            {dict.android.cta}
            <ArrowRight className="size-4" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        {/* The assistants are one more place to reach the same budget, so
            they sit with the platforms instead of holding a section. */}
        <div className="flex flex-col rounded-[var(--radius-large)] bg-surface p-7 outline outline-1 -outline-offset-1 outline-black/[0.08] sm:p-8 md:col-span-2 lg:col-span-1">
          <MessagesSquare className="size-7 text-primary" strokeWidth={1.7} />
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <h3 className="text-2xl font-semibold tracking-[-0.025em]">
              {assistantDict.heading}
            </h3>
            <Badge>{assistantDict.status}</Badge>
          </div>
          <p className="mt-3 leading-relaxed text-text-secondary">
            {assistantDict.intro}
          </p>
          <Link
            href={localizedPath(locale, ASSISTANT_ROUTE)}
            className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 font-semibold text-primary underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            data-cta-name="decouvrir_assistant"
            data-cta-location="platforms"
            data-cta-destination={ASSISTANT_ROUTE}
          >
            {assistantDict.cta}
            <ArrowRight className="size-4" strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </Section>
  );
}

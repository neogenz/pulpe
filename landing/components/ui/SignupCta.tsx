import type { ReactNode } from "react";
import { Button } from "./Button";
import { angularUrl, ANDROID_PLAY_STORE_URL, IOS_APP_URL } from "@/lib/config";
import { cn } from "@/lib/cn";
import type { Locale } from "@/lib/i18n";

/**
 * The sign-up button, which on a phone leads to the App Store or the Play Store
 * instead of the web sign-up. The page is prerendered, so the three buttons ship
 * and the inline head script picks one through `data-ios` or `data-android`
 * before first paint: no hydration mismatch, no button swapping under the
 * visitor's thumb.
 */
export function SignupCta({
  locale,
  utmContent,
  ctaName,
  ctaLocation,
  label,
  appStoreLabel,
  playStoreLabel,
  className,
  ...buttonProps
}: {
  locale: Locale;
  utmContent: string;
  ctaName: string;
  ctaLocation: string;
  label: ReactNode;
  appStoreLabel: ReactNode;
  playStoreLabel: ReactNode;
  className?: string;
  variant?: "primary" | "inverse";
  glow?: boolean;
  tabIndex?: number;
}) {
  return (
    <>
      <Button
        {...buttonProps}
        href={angularUrl("/signup", utmContent, locale)}
        className={cn("ios:hidden android:hidden", className)}
        data-cta-name={ctaName}
        data-cta-location={ctaLocation}
        data-cta-destination="/signup"
      >
        {label}
      </Button>
      <Button
        {...buttonProps}
        href={IOS_APP_URL}
        className={cn("not-ios:hidden", className)}
        data-cta-name={ctaName}
        data-cta-location={ctaLocation}
        data-cta-destination={IOS_APP_URL}
      >
        {appStoreLabel}
      </Button>
      <Button
        {...buttonProps}
        href={ANDROID_PLAY_STORE_URL}
        className={cn("not-android:hidden", className)}
        data-cta-name={ctaName}
        data-cta-location={ctaLocation}
        data-cta-destination={ANDROID_PLAY_STORE_URL}
      >
        {playStoreLabel}
      </Button>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { SignupCta } from "./SignupCta";
import { HERO_CTA_COVERED_EVENT, HERO_CTA_ID } from "@/lib/config";
import type { Locale } from "@/lib/i18n";

/**
 * Persistent CTA below the desktop header breakpoint: appears once the hero's
 * call to action has scrolled away or gone under the Matterhorn, and steps
 * aside when the final CTA is on screen.
 * Shown up to `lg` because the header's own CTA only appears at `lg` —
 * without it, tablets (768–1023px) would have no persistent way to sign up.
 * Hidden with visibility (not just opacity) so it never grabs focus or taps.
 * The opaque shell is load-bearing, not decoration: the bar travels over
 * `#platforms`, whose card is `bg-primary`, and a bare green button on green
 * loses its boundary entirely.
 */
export function StickyCTA({
  label,
  appStoreLabel,
  locale,
}: {
  label: string;
  appStoreLabel: string;
  locale: Locale;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const heroCta = document.getElementById(HERO_CTA_ID);
    const finalCta = document.getElementById("final-cta");
    if (!heroCta) return;

    // Gone means scrolled above the screen, not still waiting below it on a
    // short landscape phone.
    let heroCtaGone = false;
    let heroCtaCovered = false;
    let finalVisible = false;
    const update = () =>
      setVisible((heroCtaGone || heroCtaCovered) && !finalVisible);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroCta) {
            heroCtaGone =
              !entry.isIntersecting && entry.boundingClientRect.top < 0;
          } else finalVisible = entry.isIntersecting;
        }
        update();
      },
      { threshold: 0 },
    );
    const onCovered = (event: Event) => {
      heroCtaCovered = (event as CustomEvent<boolean>).detail;
      update();
    };

    observer.observe(heroCta);
    if (finalCta) observer.observe(finalCta);
    addEventListener(HERO_CTA_COVERED_EVENT, onCovered);
    return () => {
      observer.disconnect();
      removeEventListener(HERO_CTA_COVERED_EVENT, onCovered);
    };
  }, []);

  return (
    <div
      // Pleine largeur sur téléphone, où la barre est la cible du pouce. Au-delà
      // de 640px elle se resserre en pastille centrée : sur une tablette, 736px
      // de capsule pour un libellé de 250px lisaient comme un chrome d'app
      // mobile posé sur une page qui a la place d'un bouton.
      className={`fixed inset-x-4 z-40 transition-[opacity,translate,visibility] duration-300 motion-reduce:transition-none sm:mx-auto sm:max-w-sm lg:hidden ${
        visible
          ? "translate-y-0 opacity-100"
          : "invisible translate-y-4 opacity-0"
      }`}
      style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="rounded-full bg-surface p-1.5 shadow-glass">
        <SignupCta
          locale={locale}
          utmContent="sticky_cta_commencer"
          glow
          className="w-full"
          ctaName="commencer"
          ctaLocation="sticky_cta"
          label={label}
          appStoreLabel={appStoreLabel}
          tabIndex={visible ? undefined : -1}
        />
      </div>
    </div>
  );
}

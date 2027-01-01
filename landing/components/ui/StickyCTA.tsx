"use client";

import { useEffect, useState } from "react";
import { SignupCta } from "./SignupCta";
import { HERO_CTA_ID } from "@/lib/config";
import type { Locale } from "@/lib/i18n";

export function StickyCTA({
  label,
  appStoreLabel,
  playStoreLabel,
  locale,
}: {
  label: string;
  appStoreLabel: string;
  playStoreLabel: string;
  locale: Locale;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const heroCta = document.getElementById(HERO_CTA_ID);
    const finalCta = document.getElementById("final-cta");
    const footer = document.querySelector("main + footer");
    const header = document.querySelector("header");
    const cover = document.querySelector<HTMLElement>(".hero-cover");
    const actions = document.getElementById("hero-actions");
    const copy = document.getElementById("hero-copy");
    if (!heroCta || !header || !cover || !actions || !copy) return;
    const horizon = copy.closest<HTMLElement>(".hero-horizon")!;
    const sky = copy.closest<HTMLElement>(".hero-sky")!;
    // Covered buttons leave the Tab order only: a click still reaches the part
    // of a button the mountain leaves visible, and the shield cut to the
    // painted outline takes the rest.
    const skip = (covered: boolean) =>
      actions
        .querySelectorAll("a")
        .forEach((button) =>
          covered
            ? button.setAttribute("tabindex", "-1")
            : button.removeAttribute("tabindex"),
        );

    let observer: IntersectionObserver | undefined;
    const resize = new ResizeObserver(() => {
      observer?.disconnect();
      const start = horizon.offsetTop;
      const height = copy.offsetHeight;
      // A narrow phone may stack the buttons, which puts the first one higher up the slope.
      const depth = height - actions.offsetTop;
      sky.style.setProperty("--copy-height", `${height}px`);
      cover.style.setProperty("--actions-depth", `${start + depth}px`);
      const pinned = cover.offsetHeight > 0;
      const trigger = pinned ? cover : heroCta;
      const top = pinned ? 0 : header.getBoundingClientRect().bottom;
      let heroGone = false;
      // On short screens the signup panel can scroll past the header before the language links appear.
      let finalVisible = false;
      let footerVisible = false;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.target === trigger) {
              heroGone = !entry.isIntersecting;
              skip(pinned && heroGone);
            } else if (entry.target === finalCta)
              finalVisible = entry.isIntersecting;
            else footerVisible = entry.isIntersecting;
          }
          setVisible(heroGone && !finalVisible && !footerVisible);
        },
        { rootMargin: `-${top}px 0px 0px` },
      );
      observer.observe(trigger);
      if (finalCta) observer.observe(finalCta);
      if (footer) observer.observe(footer);
    });
    resize.observe(header);
    resize.observe(cover);
    resize.observe(copy);
    resize.observe(sky);
    return () => {
      resize.disconnect();
      skip(false);
      observer?.disconnect();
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
          playStoreLabel={playStoreLabel}
          tabIndex={visible ? undefined : -1}
        />
      </div>
    </div>
  );
}

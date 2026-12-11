"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Dictionary } from "@/content/dictionary";
import { formatMoney } from "@/lib/amount";
import { HERO_CTA_COVERED_EVENT, HERO_CTA_ID } from "@/lib/config";
import type { HeroFormat, labelSpots, Season } from "@/lib/heroSeason";
import type { Locale } from "@/lib/i18n";
import { useVisitorCurrency } from "@/lib/visitorCurrency";
import { MONTH_AVAILABLE, monthNames, ONE_OFFS } from "@/lib/yearPlan";

// The top of the Matterhorn as a share of the picture's height: below that
// line, the mountain hides the text that scrolls under it.
const SUMMIT = { wide: 0.4, phone: 0.38 };
const SIZES = { wide: "0 0 1536 864", phone: "0 0 864 1536" };
// Width of the mask that uncovers the line, wider than the line itself; the
// phone picture is drawn smaller on screen, so its line is wider in its pixels.
const REVEAL = { wide: 20, phone: 30 };

type Trail = Record<
  HeroFormat,
  { ink: string; line: string; pins: ReturnType<typeof labelSpots> }
>;

const PHONE = "(max-width: 560px)";
const MONTHS = [6, 7, 11] as const;

export function HeroMountain({
  season,
  trail,
  dict,
  yearBoardDict,
  locale,
}: {
  season: Season;
  trail: Trail;
  dict: Dictionary["home"]["hero"];
  yearBoardDict: Dictionary["home"]["yearBoard"];
  locale: Locale;
}) {
  const currency = useVisitorCurrency();
  const sceneRef = useRef<HTMLDivElement>(null);
  const placeRef = useRef<() => void>(undefined);
  const longMonths = useMemo(() => monthNames(locale), [locale]);
  const shortMonths = useMemo(() => monthNames(locale, "short"), [locale]);

  useEffect(() => {
    const scene = sceneRef.current;
    const copy = document.getElementById("hero-copy");
    if (!scene || !copy) return;

    const phone = matchMedia(PHONE);
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const [startPin, ...monthPins] =
      scene.querySelectorAll<HTMLElement>(".hero-pin");
    let format: HeroFormat = "wide";
    let reveal: SVGPathElement;
    let frame = 0;
    let started = false;
    // Scroll position when the line was done drawing.
    let drawnAt = Infinity;
    let live = true;
    // Top of the highest label and bottom of the lowest dot, in scene pixels
    // from its top.
    let span = { top: Infinity, bottom: -Infinity };

    // Lifts each label on its stem until it touches no other label, no month
    // dot and not the text above the picture. `straight` labels stand above
    // their dot; `lean` labels lean away from the group so the stems above can
    // pass beside them, and `leanFirst` tries every height before giving up a
    // direction. Returns how many labels found no room and were hidden.
    const placeLabels = (mode: "straight" | "lean" | "leanFirst") => {
      const width = scene.clientWidth;
      const top = copy.offsetTop + copy.offsetHeight - scene.offsetTop + 10;
      const all = [startPin, ...monthPins];
      const compact = scene.classList.contains("compact");
      span = { top: Infinity, bottom: -Infinity };
      all.forEach((pin, i) =>
        pin.classList.toggle("crowded", !trail[format].pins[i]),
      );
      const taken = monthPins
        .filter((pin) => !pin.classList.contains("crowded"))
        .map((pin) => ({
          l: pin.offsetLeft - 10,
          r: pin.offsetLeft + 10,
          t: pin.offsetTop - 10,
          b: pin.offsetTop + 10,
        }));
      type Box = (typeof taken)[number];
      const hit = (a: Box) =>
        taken.some(
          (q) =>
            a.l < q.r + 8 && a.r > q.l - 8 && a.t < q.b + 8 && a.b > q.t - 8,
        );
      const centre =
        taken.reduce((sum, box) => sum + box.l + 10, 0) / taken.length;
      all
        .filter((pin) => !pin.classList.contains("crowded"))
        .sort((a, b) => b.offsetTop - a.offsetTop)
        .forEach((pin) => {
          const tag = pin.firstElementChild as HTMLElement;
          const x = pin.offsetLeft;
          const y = pin.offsetTop;
          const w = tag.offsetWidth;
          const h = tag.offsetHeight;
          const away = x < centre ? -1 : 1;
          const shifts =
            mode === "straight"
              ? [0, -0.32, 0.32]
              : [0.38 * away, 0.2 * away, 0, -0.2 * away, -0.38 * away];
          const stems: number[] = [];
          // On a narrow scene the start chip sits just under July's dot, and
          // at 320px it only fits there on a shorter stem.
          const lowest = pin !== startPin ? 34 : compact ? 8 : 14;
          for (let stem = lowest; stem <= 260; stem += 18) {
            stems.push(stem);
          }
          const tries =
            mode === "leanFirst"
              ? shifts.flatMap((shift) => stems.map((stem) => [stem, shift]))
              : stems.flatMap((stem) => shifts.map((shift) => [stem, shift]));
          let pick: { stem: number; dx: number; box: Box } | null = null;
          for (const [stem, shift] of tries) {
            const l = Math.min(
              Math.max(x - w / 2 + shift * w, 8),
              width - 8 - w,
            );
            const box = { l, r: l + w, t: y - stem - h, b: y - stem };
            const stemBox = { l: x - 1, r: x + 1, t: box.b, b: y - 20 };
            if (
              x < l + 10 ||
              x > l + w - 10 ||
              box.t < top ||
              hit(box) ||
              hit(stemBox)
            ) {
              continue;
            }
            pick = { stem, dx: l - (x - w / 2), box };
            break;
          }
          pin.classList.toggle("crowded", !pick);
          if (!pick) return;
          taken.push(pick.box, {
            l: x - 1,
            r: x + 1,
            t: pick.box.b,
            b: y - 20,
          });
          span = {
            top: Math.min(span.top, pick.box.t),
            bottom: Math.max(span.bottom, y + 8),
          };
          pin.style.setProperty("--stem", `${pick.stem}px`);
          tag.style.setProperty("--dx", `${pick.dx}px`);
        });
      return all.filter((pin) => pin.classList.contains("crowded")).length;
    };

    // Under 760px of scene, labels are short and lean, as in the prototype; on
    // a small tablet, which keeps August, they may lean height before direction
    // when that hides fewer of them. A wider scene keeps them straight when
    // they all fit; from 760 to about 1280px July's label blocks August's stem,
    // so they lean the same way, unless that hides even more of them.
    const place = () => {
      const compact = scene.clientWidth < 760;
      scene.classList.toggle("compact", compact);
      if (compact) {
        const hiddenLean = placeLabels("lean");
        if (
          format === "wide" &&
          hiddenLean &&
          placeLabels("leanFirst") > hiddenLean
        ) {
          placeLabels("lean");
        }
        return;
      }
      const hiddenStraight = placeLabels("straight");
      if (hiddenStraight && placeLabels("leanFirst") > hiddenStraight) {
        placeLabels("straight");
      }
    };
    placeRef.current = place;

    // Pins the labels on the path of the picture on screen, wide or phone.
    const build = () => {
      format = phone.matches ? "phone" : "wide";
      reveal = scene.querySelector(`.hero-trail-${format} .hero-trail-stroke`)!;
      trail[format].pins.forEach((spot, i) => {
        const pin = [startPin, ...monthPins][i];
        if (!spot) return;
        pin.style.left = `${spot.x}%`;
        pin.style.top = `${spot.y}%`;
      });
      place();
    };

    // The progress runs along the path's length and each label lights up when
    // the line reaches it. On the phone the line has no ink behind the grass
    // crest, so it pauses there before going on.
    const draw = (progress: number) => {
      // The mask path carries pathLength="1", so the dash offset is the share left to uncover.
      reveal.style.strokeDashoffset = String(1 - progress);
      [startPin, ...monthPins].forEach((pin, i) => {
        const spot = trail[format].pins[i];
        pin.classList.toggle("on", !!spot && progress >= spot.at);
      });
    };

    // The labels fade once the visitor has scrolled 90px past the point where
    // all of them are on screen and lit, or sooner if the text sliding down
    // would run under them.
    const fade = () => {
      const shift = Math.min(scrollY, 700) * 0.42;
      const allSeenAt = Math.max(
        scrollY + scene.getBoundingClientRect().top + span.bottom - innerHeight,
        drawnAt,
        0,
      );
      const textBottom = copy.offsetTop + copy.offsetHeight - scene.offsetTop;
      scene.classList.toggle(
        "away",
        scrollY > allSeenAt + 90 || textBottom + shift + 10 > span.top,
      );
    };

    // On a phone the path lies below the first screen, so the line waits for
    // its start to come into view; otherwise nobody would see it drawn.
    const begin = () => {
      if (
        started ||
        still.matches ||
        scene.getBoundingClientRect().top + startPin.offsetTop >= innerHeight
      ) {
        return;
      }
      started = true;
      // 1.1s after the page starts loading, as in the prototype; a slow
      // hydration does not push the drawing further back.
      const start = Math.max(performance.now(), 1100);
      const duration = 2800;
      const step = (now: number) => {
        const t = Math.min(Math.max((now - start) / duration, 0), 1);
        draw(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        if (t < 1) {
          frame = requestAnimationFrame(step);
        } else {
          drawnAt = scrollY;
          fade();
        }
      };
      frame = requestAnimationFrame(step);
    };

    // Shows the line whole, at once.
    const finish = () => {
      cancelAnimationFrame(frame);
      started = true;
      drawnAt = Math.min(drawnAt, scrollY);
      build();
      draw(1);
    };
    if (still.matches) {
      finish();
    } else {
      build();
      draw(0);
      begin();
    }

    phone.addEventListener("change", finish);
    still.addEventListener("change", finish);
    document.fonts.ready.then(() => live && place());
    // The text above can change height (a dismissed banner, a late font) and
    // bring the path into view without any scroll.
    const resize = new ResizeObserver(() => {
      place();
      begin();
    });
    resize.observe(scene);
    resize.observe(copy);

    // The text lags behind the page while scrolling, so the mountain rises over
    // it. Once the summit passes the call-to-action row, its buttons are under
    // the picture: they stop taking clicks meant for the mountain, and the
    // sticky call to action takes over.
    const cta = document.getElementById(HERO_CTA_ID);
    let ticking = false;
    let covered = false;
    const onScroll = () => {
      if (still.matches || ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const row = cta?.getBoundingClientRect();
        const picture = scene.getBoundingClientRect();
        const nowCovered =
          !!row &&
          row.top + row.height / 2 >
            picture.top + picture.height * SUMMIT[format];
        copy.style.translate = `0 ${Math.min(scrollY, 700) * 0.42}px`;
        begin();
        fade();
        if (nowCovered !== covered) {
          covered = nowCovered;
          copy.style.pointerEvents = covered ? "none" : "";
          dispatchEvent(
            new CustomEvent(HERO_CTA_COVERED_EVENT, { detail: covered }),
          );
        }
        ticking = false;
      });
    };
    addEventListener("scroll", onScroll, { passive: true });
    // A reload can land in the middle of the page.
    onScroll();

    return () => {
      live = false;
      cancelAnimationFrame(frame);
      phone.removeEventListener("change", finish);
      still.removeEventListener("change", finish);
      resize.disconnect();
      removeEventListener("scroll", onScroll);
      placeRef.current = undefined;
    };
  }, [trail]);

  // The labels change width when the visitor's currency replaces the
  // prerendered francs, so they are placed again.
  useEffect(() => placeRef.current?.(), [currency]);

  return (
    <>
      <div className="hero-clouds" aria-hidden="true">
        <div>
          <i className="hero-glow" />
          <i className="hero-cloud hero-cloud-1" />
          <i className="hero-cloud hero-cloud-2" />
          <i className="hero-cloud hero-cloud-3" />
        </div>
      </div>
      <div ref={sceneRef} className="hero-scene">
        {/* AVIF weighs 40% less at the same fidelity; webp stays for iOS 15. */}
        <picture>
          <source
            media={PHONE}
            type="image/avif"
            srcSet={`/hero/${season}-mobile.avif`}
            width={864}
            height={1536}
          />
          <source
            media={PHONE}
            srcSet={`/hero/${season}-mobile.webp`}
            width={864}
            height={1536}
          />
          <source type="image/avif" srcSet={`/hero/${season}-desktop.avif`} />
          <img
            src={`/hero/${season}-desktop.webp`}
            alt={dict.sceneAlt}
            width={1536}
            height={864}
            fetchPriority="high"
          />
        </picture>
        {(["wide", "phone"] as const).map((name) => (
          <svg
            key={name}
            className={`hero-trail-${name}`}
            viewBox={SIZES[name]}
            aria-hidden="true"
          >
            <mask id={`hero-reveal-${name}`} maskUnits="userSpaceOnUse">
              <path
                className="hero-trail-stroke"
                d={trail[name].line}
                pathLength={1}
                strokeWidth={REVEAL[name]}
              />
            </mask>
            <path
              className="hero-trail-ink"
              d={trail[name].ink}
              mask={`url(#hero-reveal-${name})`}
            />
          </svg>
        ))}
        {/* The year board right below says the same thing to screen readers. */}
        <div className="hero-pins" aria-hidden="true">
          <div className="hero-pin hero-pin-start">
            <div className="hero-tag">{dict.trailStart}</div>
            <i className="hero-stem" />
          </div>
          {MONTHS.map((month) => {
            const oneOff = ONE_OFFS[month]!;
            const what = yearBoardDict.oneOffs[oneOff.kind];
            return (
              <div key={month} className="hero-pin">
                <div className="hero-tag">
                  <span className="hero-long">
                    <b>{longMonths[month]}</b> · {what}{" "}
                    {formatMoney(oneOff.amount, currency)}
                  </span>
                  <span className="hero-short">
                    {/* German capitalises its nouns. */}
                    <b>{shortMonths[month]}</b>{" "}
                    {locale === "de" ? what : what.toLocaleLowerCase(locale)}
                  </span>
                  <strong>
                    <span className="hero-long">{yearBoardDict.left} </span>
                    <span className="hero-short hero-short-left">
                      {dict.trailLeftShort}{" "}
                    </span>
                    <span>{formatMoney(MONTH_AVAILABLE[month], currency)}</span>
                  </strong>
                </div>
                <i className="hero-stem" />
                <i className="hero-dot" />
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

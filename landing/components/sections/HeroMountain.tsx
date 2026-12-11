"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Dictionary } from "@/content/dictionary";
import { formatMoney } from "@/lib/amount";
import { HERO_CTA_COVERED_EVENT, HERO_CTA_ID } from "@/lib/config";
import type { Season } from "@/lib/heroSeason";
import type { Locale } from "@/lib/i18n";
import { useVisitorCurrency } from "@/lib/visitorCurrency";
import { MONTH_AVAILABLE, monthNames, ONE_OFFS } from "@/lib/yearPlan";

// Where each label stands on the trail, as a share of its length: the year
// starts at the bottom of the picture, then July, August and December. On a
// phone the trail ends higher in the picture, so December stops a bit earlier.
// `summit` is the top of the Matterhorn as a share of the picture's height:
// below that line, the mountain hides the text that scrolls under it.
const LAYOUTS = {
  wide: {
    width: 1536,
    height: 864,
    summit: 0.4,
    start: 0.03,
    months: [6 / 11, 7 / 11, 0.985],
  },
  phone: {
    width: 864,
    height: 1536,
    summit: 0.38,
    start: 0.08,
    months: [6 / 11, 7 / 11, 0.95],
  },
} as const;

const PHONE = "(max-width: 560px)";
const MONTHS = [6, 7, 11] as const;

export function HeroMountain({
  season,
  paths,
  dict,
  yearBoardDict,
  locale,
}: {
  season: Season;
  paths: { wide: string; phone: string };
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
    let strokes: NodeListOf<SVGPathElement>;
    let layout: (typeof LAYOUTS)[keyof typeof LAYOUTS] = LAYOUTS.wide;
    let line: SVGPathElement;
    let walker: SVGCircleElement;
    let length = 0;
    let frame = 0;

    // Lifts each label on its stem until it touches no other label, no month
    // dot and not the text above the picture. `straight` labels stand above
    // their dot; `lean` labels lean away from the group so the stems above can
    // pass beside them, and `leanFirst` tries every height before giving up a
    // direction. Returns how many labels found no room and were hidden.
    const placeLabels = (mode: "straight" | "lean" | "leanFirst") => {
      const width = scene.clientWidth;
      const top = copy.offsetTop + copy.offsetHeight - scene.offsetTop + 10;
      const all = [startPin, ...monthPins];
      all.forEach((pin) => pin.classList.remove("crowded"));
      const taken = monthPins.map((pin) => ({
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
        monthPins.reduce((sum, pin) => sum + pin.offsetLeft, 0) /
        monthPins.length;
      // A phone has room for two labels between the text and the trail: keep
      // July (the taxes example) and December, drop August.
      if (phone.matches) {
        monthPins[1].classList.add("crowded");
      }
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
          for (let stem = pin === startPin ? 14 : 34; stem <= 260; stem += 18) {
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
          !phone.matches &&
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

    // Pins the labels on the trail of the picture on screen, wide or phone.
    const build = () => {
      layout = phone.matches ? LAYOUTS.phone : LAYOUTS.wide;
      const svg = scene.querySelector(
        phone.matches ? ".hero-trail-phone" : ".hero-trail-wide",
      )!;
      strokes = svg.querySelectorAll(".hero-trail-stroke");
      line = svg.querySelector(".hero-trail-line")!;
      walker = svg.querySelector(".hero-walker")!;
      length = line.getTotalLength();
      [layout.start, ...layout.months].forEach((share, i) => {
        const point = line.getPointAtLength(length * share);
        const pin = [startPin, ...monthPins][i];
        pin.style.left = `${(point.x / layout.width) * 100}%`;
        pin.style.top = `${(point.y / layout.height) * 100}%`;
      });
      place();
    };

    const draw = (progress: number) => {
      // The paths carry pathLength="1", so the dash offset is the share left to draw.
      strokes.forEach((stroke) => {
        stroke.style.strokeDashoffset = String(1 - progress);
      });
      const point = line.getPointAtLength(length * progress);
      walker.setAttribute("cx", String(point.x));
      walker.setAttribute("cy", String(point.y));
      walker.setAttribute("opacity", progress > 0 && progress < 1 ? "1" : "0");
      monthPins.forEach((pin, i) =>
        pin.classList.toggle("on", progress >= layout.months[i] - 0.001),
      );
      startPin.classList.toggle("on", progress > 0.02);
    };

    build();
    if (still.matches) {
      draw(1);
    } else {
      draw(0);
      // 1.1s after the page starts loading, as in the prototype; a slow
      // hydration does not push the drawing further back.
      const start = Math.max(performance.now(), 1100);
      const duration = 2800;
      const step = (now: number) => {
        const t = Math.min(Math.max((now - start) / duration, 0), 1);
        draw(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }

    const onFormatChange = () => {
      cancelAnimationFrame(frame);
      build();
      draw(1);
    };
    phone.addEventListener("change", onFormatChange);
    document.fonts.ready.then(place);
    const resize = new ResizeObserver(place);
    resize.observe(scene);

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
            picture.top + picture.height * layout.summit;
        copy.style.translate = `0 ${Math.min(scrollY, 700) * 0.42}px`;
        scene.classList.toggle("away", scrollY > 90);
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
      cancelAnimationFrame(frame);
      phone.removeEventListener("change", onFormatChange);
      resize.disconnect();
      removeEventListener("scroll", onScroll);
      placeRef.current = undefined;
    };
  }, []);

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
        <svg
          className="hero-trail-wide"
          viewBox="0 0 1536 864"
          aria-hidden="true"
        >
          <path
            className="hero-trail-stroke hero-trail-halo"
            d={paths.wide}
            pathLength={1}
            strokeWidth={9}
          />
          <path
            className="hero-trail-stroke hero-trail-line"
            d={paths.wide}
            pathLength={1}
            strokeWidth={3.6}
          />
          <circle className="hero-walker" r={8} strokeWidth={3} opacity={0} />
        </svg>
        <svg
          className="hero-trail-phone"
          viewBox="0 0 864 1536"
          aria-hidden="true"
        >
          <path
            className="hero-trail-stroke hero-trail-halo"
            d={paths.phone}
            pathLength={1}
            strokeWidth={15}
          />
          <path
            className="hero-trail-stroke hero-trail-line"
            d={paths.phone}
            pathLength={1}
            strokeWidth={6.5}
          />
          <circle className="hero-walker" r={13} strokeWidth={5} opacity={0} />
        </svg>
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

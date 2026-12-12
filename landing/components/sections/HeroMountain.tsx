"use client";

import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import type { Dictionary } from "@/content/dictionary";
import { formatMoney } from "@/lib/amount";
import type { HeroFormat, labelSpots, Season } from "@/lib/heroSeason";
import type { Locale } from "@/lib/i18n";
import { useVisitorCurrency } from "@/lib/visitorCurrency";
import {
  FULL_MONTH,
  MONTH_AVAILABLE,
  monthNames,
  ONE_OFFS,
} from "@/lib/yearPlan";

const SIZES = { wide: "0 0 1536 864", phone: "0 0 864 1536" };
// Width of the mask that uncovers the line, wider than the line itself; the
// phone picture is drawn smaller on screen, so its line is wider in its pixels.
const REVEAL = { wide: 20, phone: 30 };

type Trail = {
  ink: string;
  shield: string;
  line: string;
  pins: ReturnType<typeof labelSpots>;
};

const PHONE = "(max-width: 560px)";
const NIGHT = "(prefers-color-scheme: dark)";
const MONTHS = [6, 11] as const;

export function HeroMountain({
  season,
  trail,
  dict,
  yearBoardDict,
  locale,
}: {
  season: Season;
  trail: { wide: Trail; phone: Trail & { foreground: string } };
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

    const horizon = copy.closest<HTMLElement>(".hero-horizon")!;
    const phone = matchMedia(PHONE);
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const [startPin, ...monthPins] =
      scene.querySelectorAll<HTMLElement>(".hero-pin");
    let format: HeroFormat = "wide";
    let reveal: SVGPathElement;
    let frame = 0;
    let live = true;

    // Lifts each label on its stem until it touches no other label, no month
    // dot and not the text above the picture. `straight` labels stand above
    // their dot; `lean` labels lean away from the group so the stems above can
    // pass beside them, and `leanFirst` tries every height before giving up a
    // direction. Returns how many labels found no room and were hidden.
    const placeLabels = (mode: "straight" | "lean" | "leanFirst") => {
      const width = scene.clientWidth;
      // A sticky element’s offsetTop changes with scroll, but the labels belong to the painting.
      const top = horizon.offsetTop + copy.offsetHeight - scene.offsetTop + 10;
      const all = [startPin, ...monthPins];
      const compact = scene.classList.contains("compact");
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
        taken.reduce((sum, box) => sum + box.l + 10, 0) / taken.length;
      all
        .sort((a, b) => b.offsetTop - a.offsetTop)
        .forEach((pin) => {
          const tag = pin.firstElementChild as HTMLElement;
          const x = pin.offsetLeft;
          const y = pin.offsetTop;
          const w = tag.offsetWidth;
          const h = tag.offsetHeight;
          const away = x < centre ? -1 : 1;
          const besidePath = pin === startPin && phone.matches;
          const shifts =
            mode === "straight"
              ? [0, -0.32, 0.32]
              : [0.38 * away, 0.2 * away, 0, -0.2 * away, -0.38 * away];
          const stems: number[] = [];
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
              Math.max(besidePath ? x + 10 : x - w / 2 + shift * w, 8),
              width - 8 - w,
            );
            const box = { l, r: l + w, t: y - stem - h, b: y - stem };
            const stemBox = { l: x - 1, r: x + 1, t: box.b, b: y - 20 };
            if (
              (!besidePath && (x < l + 10 || x > l + w - 10)) ||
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

    // On the portrait illustration the labels lean apart to leave the signpost visible.
    const place = () => {
      const compact = scene.clientWidth < 760;
      scene.classList.toggle("compact", compact);
      const mode = phone.matches ? "lean" : "straight";
      const hidden = placeLabels(mode);
      if (hidden && placeLabels("leanFirst") > hidden) placeLabels(mode);
    };
    placeRef.current = place;

    // Pins the labels on the path of the picture on screen, wide or phone.
    const build = () => {
      format = phone.matches ? "phone" : "wide";
      reveal = scene.querySelector(`.hero-trail-${format} .hero-trail-stroke`)!;
      trail[format].pins.forEach((spot, i) => {
        const pin = [startPin, ...monthPins][i];
        pin.style.left = `${spot.x}%`;
        pin.style.top = `${spot.y}%`;
      });
      place();
    };

    const draw = (progress: number) => {
      // The mask path carries pathLength="1", so the dash offset is the share left to uncover.
      reveal.style.strokeDashoffset = String(1 - progress);
      [startPin, ...monthPins].forEach((pin, i) => {
        const spot = trail[format].pins[i];
        pin.classList.toggle("on", progress >= spot.at);
      });
    };

    // On short screens the trail can start below the fold.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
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
    });

    const finish = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      build();
      draw(1);
    };

    if (still.matches) {
      finish();
    } else {
      build();
      draw(0);
      observer.observe(startPin);
      observer.observe(monthPins[0]);
      // A label stands above its dot, so on a 1280×720 screen it is on the
      // first screen while the dot is still just below it.
      observer.observe(startPin.firstElementChild!);
      observer.observe(monthPins[0].firstElementChild!);
    }

    phone.addEventListener("change", finish);
    still.addEventListener("change", finish);
    document.fonts.ready.then(() => live && place());
    const resize = new ResizeObserver(place);
    resize.observe(scene);
    resize.observe(copy);

    return () => {
      live = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      phone.removeEventListener("change", finish);
      still.removeEventListener("change", finish);
      resize.disconnect();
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
      <div
        ref={sceneRef}
        className="hero-scene"
        style={
          {
            "--shield-wide": trail.wide.shield,
            "--shield-phone": trail.phone.shield,
          } as CSSProperties
        }
      >
        {/* AVIF weighs 40% less at the same fidelity; webp stays for iOS 15.
          The night pictures keep the day silhouette and path, so the same
          measures apply. The browser takes the first source that matches. */}
        <picture>
          {(
            [
              [`${PHONE} and ${NIGHT}`, "mobile-nuit"],
              [PHONE, "mobile"],
              [NIGHT, "desktop-nuit"],
            ] as const
          ).flatMap(([media, file]) =>
            (["avif", "webp"] as const).map((type) => (
              <source
                key={`${file}.${type}`}
                media={media}
                type={`image/${type}`}
                srcSet={`/hero/${season}-${file}.${type}`}
                {...(file.startsWith("mobile") && { width: 864, height: 1536 })}
              />
            )),
          )}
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
              {name === "phone" && (
                <path d={trail.phone.foreground} fill="black" />
              )}
            </mask>
            <path
              className="hero-trail-ink"
              d={trail[name].ink}
              mask={`url(#hero-reveal-${name})`}
            />
          </svg>
        ))}
        <div>
          <div className="hero-pin hero-pin-start">
            <div className="hero-tag">
              <span className="hero-long">{dict.trailStart}</span>
              <span className="hero-short">{dict.trailStartShort}</span>{" "}
              {formatMoney(FULL_MONTH, currency)}
            </div>
            <i className="hero-stem" />
          </div>
          {MONTHS.map((month) => {
            const oneOff = ONE_OFFS[month]!;
            const what = yearBoardDict.oneOffs[oneOff.kind];
            return (
              <div key={month} className="hero-pin">
                <div className="hero-tag">
                  <span className="hero-long">
                    <b>{longMonths[month]}</b> · {what}
                  </span>
                  <span className="hero-short">
                    {/* German capitalises its nouns, and Christmas is a name
                      in every language. */}
                    <b>{shortMonths[month]}</b>{" "}
                    {locale === "de" || oneOff.kind === "christmas"
                      ? what
                      : what.toLocaleLowerCase(locale)}
                  </span>{" "}
                  {formatMoney(oneOff.amount, currency)}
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

"use client";

import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import type { Dictionary } from "@/content/dictionary";
import { currencyUnit, formatAmount, formatMoney } from "@/lib/amount";
import type { Locale } from "@/lib/i18n";
import { useVisitorCurrency } from "@/lib/visitorCurrency";
import {
  FEATURED_MONTH,
  FULL_MONTH,
  INCOME,
  MONTH_AVAILABLE,
  ONE_OFFS,
  RECURRING,
  SAVING,
} from "@/lib/yearPlan";

// Month names come from Intl rather than the catalogue: twelve words times four
// languages that the platform already knows. The formatter is pinned to UTC so
// the prerendered HTML and the browser name the same month.
const INTL_LOCALE: Record<Locale, string> = {
  fr: "fr-CH",
  en: "en-GB",
  de: "de-CH",
  it: "it-CH",
};

// Arrow keys move the selection the way a radio group does; Home and End jump
// to the first and last month.
const STEP_BY_KEY: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

const HATCH =
  "repeating-linear-gradient(135deg, rgb(26 28 25 / 0.12) 0 2px, transparent 2px 7px)";

export function YearBoard({
  dict,
  locale,
}: {
  dict: Dictionary["home"]["yearBoard"];
  locale: Locale;
}) {
  const currency = useVisitorCurrency();
  const unit = currencyUnit(currency);
  const [selected, setSelected] = useState(FEATURED_MONTH);
  const monthRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function selectFromKey(event: KeyboardEvent) {
    const step = STEP_BY_KEY[event.key];
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? 11
          : step === undefined
            ? undefined
            : (selected + step + 12) % 12;
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    monthRefs.current[next]?.focus();
  }

  const monthNames = useMemo(() => {
    const format = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
      month: "long",
      timeZone: "UTC",
    });
    return Array.from({ length: 12 }, (_, month) => {
      const name = format.format(new Date(Date.UTC(2027, month, 15)));
      return name.charAt(0).toUpperCase() + name.slice(1);
    });
  }, [locale]);

  const oneOff = ONE_OFFS[selected];
  const left = MONTH_AVAILABLE[selected];
  const rows = [
    { label: dict.income, amount: INCOME, sign: "", isOneOff: false },
    { label: dict.recurring, amount: RECURRING, sign: "−", isOneOff: false },
    { label: dict.saving, amount: SAVING, sign: "−", isOneOff: false },
    ...(oneOff
      ? [
          {
            label: dict.oneOffs[oneOff.kind],
            amount: oneOff.amount,
            sign: "−",
            isOneOff: true,
          },
        ]
      : []),
  ];

  return (
    <figure className="overflow-hidden rounded-[var(--radius-large)] bg-surface text-left shadow-[var(--shadow-screenshot)] outline outline-1 -outline-offset-1 outline-black/10">
      <figcaption className="sr-only">{dict.caption}</figcaption>
      <div className="flex items-center gap-2.5 border-b border-text/[0.06] px-4 py-3.5 md:px-6">
        {/* A plain img on purpose: next.config sets images.unoptimized, so
            next/image would add nothing to this 22 px icon, and it breaks the
            render test that mounts YearBoard. */}
        <img
          src="/icon-64.webp"
          alt=""
          width={22}
          height={22}
          className="h-[22px] w-[22px]"
        />
        <span className="text-sm font-semibold text-text">{dict.title}</span>
      </div>

      <div className="grid md:grid-cols-[minmax(0,1fr)_17.5rem] lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="px-3.5 pb-5 pt-5 md:px-6 md:pt-6">
          <dl className="mb-5 flex flex-wrap gap-x-7 gap-y-2 tabular-nums">
            {[
              { label: dict.income, value: formatMoney(INCOME, currency) },
              {
                label: dict.recurring,
                value: `−${formatMoney(RECURRING, currency)}`,
              },
              {
                label: dict.saving,
                value: `−${formatMoney(SAVING, currency)}`,
              },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-xs font-medium text-text-secondary">
                  {item.label}
                </dt>
                <dd className="text-base font-semibold text-text">
                  {item.value}
                </dd>
              </div>
            ))}
            <div>
              <dt className="text-xs font-medium text-text-secondary">
                {dict.usual}
              </dt>
              <dd className="text-base font-semibold text-primary">
                {formatMoney(FULL_MONTH, currency)}
              </dd>
            </div>
          </dl>

          <div
            role="radiogroup"
            aria-label={dict.monthsLabel}
            onKeyDown={selectFromKey}
            className="relative grid h-52 grid-cols-12 items-end gap-[3px] sm:h-64 sm:gap-2"
          >
            {MONTH_AVAILABLE.map((available, month) => {
              const cost = ONE_OFFS[month]?.amount ?? 0;
              const isSelected = month === selected;
              return (
                <button
                  key={month}
                  ref={(node) => {
                    monthRefs.current[month] = node;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  aria-label={`${monthNames[month]}, ${available} ${unit}`}
                  onClick={() => setSelected(month)}
                  className={`flex h-full cursor-pointer flex-col gap-2 rounded-xl px-px pb-1.5 pt-1 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-hover motion-reduce:transition-none sm:px-1 ${
                    isSelected ? "bg-surface-alt" : "md:hover:bg-primary/5"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-4 text-center text-[11px] font-semibold tabular-nums ${
                      isSelected
                        ? "text-primary"
                        : "invisible text-text-secondary sm:visible"
                    }`}
                  >
                    {formatAmount(available, currency)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex flex-1 flex-col justify-end overflow-hidden rounded-lg bg-text/[0.04]"
                  >
                    {cost > 0 ? (
                      <span
                        className="border-b-2 border-surface"
                        style={{
                          height: `${(cost / FULL_MONTH) * 100}%`,
                          backgroundImage: HATCH,
                        }}
                      />
                    ) : null}
                    <span
                      className={
                        isSelected
                          ? "bg-gradient-to-b from-primary-hover to-primary"
                          : "bg-gradient-to-b from-[#5fa867] to-[#3d8f49]"
                      }
                      style={{ height: `${(available / FULL_MONTH) * 100}%` }}
                    />
                  </span>
                  <span
                    aria-hidden="true"
                    className={`text-center text-xs ${
                      isSelected
                        ? "font-semibold text-text"
                        : "font-medium text-text-secondary"
                    }`}
                  >
                    {monthNames[month].charAt(0)}
                  </span>
                </button>
              );
            })}
          </div>

          <p
            aria-hidden="true"
            className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary"
          >
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded-[3px] bg-primary" />
              {dict.legendLeft}
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="size-3 rounded-[3px]"
                style={{ backgroundImage: HATCH }}
              />
              {dict.legendOneOff}
            </span>
          </p>
        </div>

        <div
          aria-live="polite"
          aria-atomic="true"
          className="flex flex-col border-t border-text/[0.06] bg-gradient-to-b from-surface-alt to-surface p-5 md:border-l md:border-t-0 md:p-6"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-primary">
            <span
              aria-hidden="true"
              className="size-[7px] rounded-full bg-primary shadow-[0_0_0_4px_rgb(0_110_37/0.15)]"
            />
            {monthNames[selected]} · {dict.upcoming}
          </p>
          <p className="mt-4 text-sm text-text-secondary">{dict.left}</p>
          <p className="mt-1 leading-none tabular-nums">
            <span className="text-[3.25rem] font-extrabold tracking-[-0.05em] text-text">
              {formatAmount(left, currency)}
            </span>
            {/* The space keeps screen readers from reading "200CHF" as one word. */}
            <span className="ml-0.5 text-base font-semibold text-text-secondary">
              {` ${unit}`}
            </span>
          </p>
          <dl className="mt-5 border-t border-text/[0.08] text-sm tabular-nums">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex justify-between border-b border-text/[0.08] py-2"
              >
                <dt className="text-text-secondary">{row.label}</dt>
                <dd
                  className={`font-semibold ${row.isOneOff ? "text-[#8a5300]" : "text-text"}`}
                >
                  {row.sign}
                  {formatAmount(row.amount, currency)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="pretty mt-auto pt-4 text-[13px] leading-relaxed text-text-secondary">
            {oneOff ? dict.notes[oneOff.kind] : dict.notes.usual}
          </p>
        </div>
      </div>
    </figure>
  );
}

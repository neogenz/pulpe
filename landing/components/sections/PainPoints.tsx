import {
  CalendarDays,
  ChartNoAxesCombined,
  FileSpreadsheet,
} from "lucide-react";
import { Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";

const CARD_ICONS = {
  spreadsheet: FileSpreadsheet,
  tracking: ChartNoAxesCombined,
  pulpe: CalendarDays,
} as const;

export function PainPoints({
  dict,
}: {
  dict: Dictionary["home"]["painPoints"];
}) {
  const cards = (["spreadsheet", "tracking", "pulpe"] as const).map((id) => ({
    id,
    icon: CARD_ICONS[id],
    ...dict[id],
  }));

  return (
    <Section
      id="pain-points"
      className="pain-points-mesh relative overflow-hidden"
    >
      <header className="max-w-3xl">
        <h2 className="text-4xl font-bold leading-[1.12] tracking-[-0.035em] text-text sm:text-5xl">
          {dict.heading}
        </h2>
        <p className="pretty mt-6 max-w-2xl text-lg leading-relaxed text-text-secondary">
          {dict.intro}
        </p>
      </header>

      {/* The two limits alone left the visitor on a problem; the third card
          answers it in the same frame, so the comparison reads at a glance. */}
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {cards.map((card) => {
          const isPulpe = card.id === "pulpe";
          return (
            <article
              key={card.id}
              className={`flex flex-col rounded-[var(--radius-large)] p-7 outline outline-1 -outline-offset-1 sm:p-8 ${
                isPulpe
                  ? "bg-primary text-white outline-primary"
                  : "bg-surface outline-black/[0.08]"
              }`}
            >
              <span
                className={`flex size-11 items-center justify-center rounded-xl ${
                  isPulpe ? "bg-white/15" : "bg-surface-alt text-primary"
                }`}
              >
                <card.icon
                  className="size-[22px]"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </span>
              <h3
                className={`mt-6 text-xl font-semibold ${isPulpe ? "" : "text-text"}`}
              >
                {card.title}
              </h3>
              <p
                className={`pretty mt-3 leading-relaxed ${
                  isPulpe ? "text-white/85" : "text-text-secondary"
                }`}
              >
                {card.text}
              </p>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

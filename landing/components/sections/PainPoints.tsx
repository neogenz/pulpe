import { Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";

export function PainPoints({
  dict,
}: {
  dict: Dictionary["home"]["painPoints"];
}) {
  const cards = (["spreadsheet", "tracking", "pulpe"] as const).map((id) => ({
    id,
    ...dict[id],
  }));

  return (
    <Section
      id="pain-points"
      className="pain-points-mesh relative overflow-hidden"
    >
      <h2 className="balance max-w-3xl text-4xl font-bold leading-[1.12] tracking-[-0.035em] text-text sm:text-5xl">
        {dict.heading}
      </h2>

      {/* The heading states the problem; each card names the tool first, so the
          comparison reads from the labels alone before any sentence. */}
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
              <p
                className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                  isPulpe ? "bg-white/15" : "bg-surface-alt text-primary"
                }`}
              >
                {card.tag}
              </p>
              <h3
                className={`balance mt-5 text-xl font-semibold ${isPulpe ? "" : "text-text"}`}
              >
                {card.title}
              </h3>
              <p
                className={`pretty mt-2 leading-relaxed ${
                  isPulpe ? "text-white/90" : "text-text-secondary"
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

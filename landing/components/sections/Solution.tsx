import { Section } from "@/components/ui";
import type { Dictionary } from "@/content/dictionary";
import { HowItWorks } from "./HowItWorks";

export function Solution({
  dict,
  howItWorksDict,
}: {
  dict: Dictionary["home"]["solution"];
  howItWorksDict: Dictionary["home"]["howItWorks"];
}) {
  const tools = [dict.spreadsheet, dict.tracking, dict.pulpe];
  return (
    <Section id="solution">
      <div
        id="how-it-works"
        className="mx-auto max-w-3xl scroll-mt-24 text-center lg:scroll-mt-28"
      >
        <h2 className="balance text-4xl font-bold leading-[1.12] tracking-[-0.035em] sm:text-5xl">
          {dict.headingLead}
          <mark className="marker-highlight marker-highlight-strong">
            {dict.headingHighlight}
          </mark>
        </h2>
        {/* The comparison with the other tools shrinks to a few pills: the
            three steps below are what shows how Pulpe gets there first. */}
        <ul className="mt-7 flex flex-wrap justify-center gap-2">
          {tools.map((tool) => (
            <li
              key={tool.tag}
              className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-sm ${
                tool === dict.pulpe
                  ? "bg-primary text-white"
                  : "bg-surface text-text-secondary outline outline-1 -outline-offset-1 outline-black/[0.08]"
              }`}
            >
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  tool === dict.pulpe
                    ? "bg-white/15 text-white"
                    : "bg-surface-alt text-primary"
                }`}
              >
                {tool.tag}
                {/* Keeps "Tableur: Tu dois…" apart when the text is copied or
                    read aloud; a bare JSX space would be stripped. */}
                <span className="sr-only">: </span>
              </span>
              {tool.title}
            </li>
          ))}
        </ul>
      </div>

      <HowItWorks dict={howItWorksDict} />
    </Section>
  );
}

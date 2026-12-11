import Image from "next/image";
import { Check } from "lucide-react";
import type { Dictionary } from "@/content/dictionary";
import { GITHUB_URL } from "@/lib/config";

export function WhyFree({ dict }: { dict: Dictionary["home"]["whyFree"] }) {
  return (
    <section
      id="why-free"
      className="mx-auto max-w-xl px-6 pb-12 pt-10 text-center sm:py-16 lg:py-24"
    >
      <Image
        src="/maxime-portrait.webp"
        alt={dict.portraitAlt}
        width={640}
        height={800}
        className="mx-auto size-16 rounded-full object-cover object-[50%_28%] sm:size-20"
      />
      <h2 className="mt-4 text-[clamp(1.5rem,3vw,2.25rem)] font-bold leading-[1.12] tracking-[-0.035em]">
        {dict.heading}
      </h2>
      <p className="balance mt-4 leading-relaxed text-text-secondary sm:text-lg">
        {dict.intro}{" "}
        <a
          href={GITHUB_URL}
          className="underline decoration-text/30 underline-offset-4 hover:text-primary"
        >
          {dict.publicCode}
        </a>
        .
      </p>
      <ul className="mx-auto mt-5 grid w-fit gap-2 text-left text-[0.9375rem] sm:text-base">
        {dict.promises.map((promise) => (
          <li key={promise} className="flex items-start gap-2">
            <Check
              className="mt-0.5 size-5 shrink-0 text-primary"
              strokeWidth={2.5}
              aria-hidden="true"
            />
            {promise}
          </li>
        ))}
      </ul>
    </section>
  );
}

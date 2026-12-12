import type { Dictionary } from "@/content/dictionary";
import { ReviewStrip } from "./ReviewStrip";

export function Testimonials({
  dict,
}: {
  dict: Dictionary["home"]["testimonials"];
}) {
  return (
    <section
      id="testimonials"
      aria-labelledby="reviews-title"
      className="mx-auto max-w-6xl pb-12 pt-6 md:pb-16 lg:px-8 lg:pb-20 lg:pt-12"
    >
      <h2 id="reviews-title" className="sr-only">
        {dict.heading}
      </h2>
      <ReviewStrip hint={dict.hint}>
        {dict.items.map((testimonial) => (
          <blockquote
            key={testimonial.name}
            className="flex snap-start flex-col rounded-[20px] bg-surface p-5 shadow-organic outline outline-1 -outline-offset-1 outline-black/5 sm:p-6"
          >
            <p className="pretty mb-5 leading-relaxed tracking-[-0.01em] text-text">
              {dict.openQuote}
              {testimonial.lead}
              <mark className="marker-highlight marker-highlight-proof">
                {testimonial.highlight}
              </mark>
              {testimonial.tail}
              {dict.closeQuote}
            </p>
            <footer className="mt-auto flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-alt font-bold text-primary"
              >
                {testimonial.name[0]}
              </span>
              <div>
                <p className="text-sm font-semibold">{testimonial.name}</p>
                <p className="text-sm text-text-secondary">
                  {testimonial.since}
                </p>
              </div>
            </footer>
          </blockquote>
        ))}
      </ReviewStrip>
    </section>
  );
}

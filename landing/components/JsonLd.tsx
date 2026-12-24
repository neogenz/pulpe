/** Structured data. `<` is escaped so that no value can close the script. */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export function faqPage(
  entries: readonly { question: string; answer: string }[],
  id?: string,
) {
  return {
    "@type": "FAQPage",
    ...(id && { "@id": id }),
    mainEntity: entries.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

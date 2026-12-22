import type { GuideLocale } from "./chrome";
import { BUDGET_APPS, type BudgetApp } from "./budgetApps";
import { ComparisonTable } from "./ComparisonTable";

const COPY = {
  fr: {
    caption: "Dix apps de budget utilisables en Suisse, comparées",
    headers: ["App", "Prix", "Langues", "CHF", "Connexion bancaire"],
    bestForHeading: "Quelle app pour quel besoin",
    bestFor: "Idéal pour",
    limit: "Limite",
    sourcesHeading: "Sources",
    colon: "\u00a0: ",
  },
  de: {
    caption: "Zehn Budget-Apps für die Schweiz im Vergleich",
    headers: ["App", "Preis", "Sprachen", "CHF", "Bankanbindung"],
    bestForHeading: "Welche App für welchen Bedarf",
    bestFor: "Ideal für",
    limit: "Grenze",
    sourcesHeading: "Quellen",
    colon: ": ",
  },
  it: {
    caption: "Dieci app di budget usabili in Svizzera, a confronto",
    headers: ["App", "Prezzo", "Lingue", "CHF", "Collegamento bancario"],
    bestForHeading: "Quale app per quale bisogno",
    bestFor: "Ideale per",
    limit: "Limite",
    sourcesHeading: "Fonti",
    colon: ": ",
  },
} as const;

export function BudgetAppsComparison({
  locale,
  apps = BUDGET_APPS,
  caption = COPY[locale].caption,
}: {
  locale: GuideLocale;
  /** A subset for a page about one criterion, such as no bank connection. */
  apps?: readonly BudgetApp[];
  caption?: string;
}) {
  const copy = COPY[locale];
  return (
    <>
      <ComparisonTable
        caption={caption}
        headers={copy.headers}
        rows={apps.map((app) => [
          app.name,
          app.price[locale],
          app.languages[locale],
          app.chf[locale],
          app.bank[locale],
        ])}
      />

      <h2>{copy.bestForHeading}</h2>
      <ul>
        {apps.map((app) => (
          <li key={app.name}>
            <strong>{app.name}. </strong>
            {copy.bestFor}
            {copy.colon}
            {app.bestFor[locale]}. {copy.limit}
            {copy.colon}
            {app.limit[locale]}.
          </li>
        ))}
      </ul>

      <h2>{copy.sourcesHeading}</h2>
      <ul>
        {apps.map((app) => (
          <li key={app.name}>
            {app.name}
            {copy.colon}
            <a href={app.source} target="_blank" rel="noopener noreferrer">
              {new URL(app.source).hostname.replace(/^www\./, "")}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

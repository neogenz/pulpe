import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleLayout } from "@/components/guides/ArticleLayout";
import { BudgetAppsComparison } from "@/components/guides/BudgetAppsComparison";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { DE_GUIDE_CHROME } from "@/components/guides/chrome";
import {
  DE_COMPARISON_SLUG,
  DE_GUIDES,
  DE_HOW_TO_SLUG,
  DE_NO_BANK_SLUG,
  DE_PREMIUMS_SLUG,
  DE_TEMPLATE_SLUG,
  getDeGuide,
} from "@/components/guides/guides.de";
import { NoBankArticle, noBankFaq } from "@/components/guides/de/NoBankArticle";
import { TemplateArticle } from "@/components/guides/TemplateArticle";
import {
  BudgetHowToArticle,
  budgetHowToFaq,
} from "@/components/guides/de/BudgetHowToArticle";
import { guideMetadata } from "@/components/guides/guides";
import { getDictionary } from "@/content/dictionary";
import { assertPrefixedLocale } from "@/lib/i18n";
import { DE_ADVICE_SECTION_PATH, localizedPath } from "@/lib/routes";

type PageParams = { lang: string; slug: string };
type GuidePageParams = { params: Promise<PageParams> };

// L'export statique refuse un tableau vide : Next le signale comme une
// fonction absente. Cette page n'existe qu'en allemand, donc on émet
// `[lang]` et `[slug]` d'ici, sans renvoyer [] pour en/it.
export function generateStaticParams() {
  return DE_GUIDES.map((guide) => ({ lang: "de", slug: guide.slug }));
}

function resolveDeGuide(lang: string, slug: string) {
  const locale = assertPrefixedLocale(lang);
  if (locale !== "de") notFound();
  if (!DE_GUIDES.some((entry) => entry.slug === slug)) notFound();
  return getDeGuide(slug);
}

export async function generateMetadata({
  params,
}: GuidePageParams): Promise<Metadata> {
  const { lang, slug } = await params;
  return guideMetadata(resolveDeGuide(lang, slug), DE_GUIDE_CHROME);
}

function DeRelatedGuides({ slugs }: { slugs: readonly string[] }) {
  return (
    <RelatedGuides
      slugs={slugs}
      resolve={getDeGuide}
      sectionPath={DE_ADVICE_SECTION_PATH}
      locale="de"
      heading={DE_GUIDE_CHROME.relatedHeading}
    />
  );
}

const comparisonFaq = [
  {
    question: "Welche ist die beste Budget-App für die Schweiz?",
    answer:
      "Es gibt nicht die eine für alle. Für die Jahresplanung ohne Bank: Pulpe. Für das Haushaltsbudget mit dem Tool der Schweizer Budgetberatungen: BudgetCH. Für den Import von Auszügen und QR-Rechnungen: BudgetHub. Für synchronisierte Konten bei UBS oder PostFinance: Finch.",
  },
  {
    question: "Gibt es eine kostenlose Budget-App für die Schweiz?",
    answer:
      "Ja. Pulpe, BudgetCH und Finudy sind gratis und ohne Abo. BudgetHub, Finch, MoneyControl und Wallet haben eine begrenzte Gratisversion und ein kostenpflichtiges Angebot.",
  },
  {
    question: "Welche Budget-App funktioniert ohne Bankverbindung?",
    answer:
      "Pulpe, BudgetCH, MoneyControl, Finudy und Goodbudget funktionieren ohne Bankanbindung. BudgetHub importiert Dateien (CSV, camt.053, PDF) ohne Synchronisation. Finch und Wallet bieten eine Bankensynchronisation.",
  },
  {
    question: "Welche Budget-App ist Open Source?",
    answer:
      "Pulpe ist Open Source (Lizenz AGPL-3.0) und läuft direkt im Web oder auf dem iPhone. Actual Budget ist Open Source unter MIT-Lizenz, muss aber selbst installiert werden.",
  },
  {
    question: "Wie ist dieser Vergleich entstanden?",
    answer:
      "Jeder Preis und jede Funktion wurde am 6. Dezember 2026 auf der Website oder im App-Store-Eintrag der App nachgelesen. Was dort nicht steht, ist als «nicht geprüft» markiert. Keine App hat für ihren Platz bezahlt. Ich habe Pulpe entwickelt, das in der Tabelle steht.",
  },
];

const templateFaq = [
  {
    question: "Ist die Budget-Vorlage wirklich kostenlos?",
    answer:
      "Ja. Du lädst sie ohne Konto und ohne E-Mail-Adresse herunter und kannst sie anpassen, wie du willst.",
  },
  {
    question: "Funktioniert die Vorlage ohne Excel?",
    answer:
      "Ja. Sie öffnet sich in Google Sheets (Datei, dann Importieren), in Numbers auf Mac und iPhone und in LibreOffice. Die Formeln bleiben aktiv.",
  },
  {
    question: "Warum ein Budget über zwölf Monate statt eines Monatsbudgets?",
    answer:
      "Weil in der Schweiz mehrere grosse Ausgaben nur ein- oder ein paarmal im Jahr kommen: Steuern, Franchise, Serafe, Ferien. Mit zwölf Spalten siehst du, welcher Monat knapp wird, bevor er kommt.",
  },
  {
    question: "Enthält die Vorlage Schweizer Richtwerte?",
    answer:
      "Nein. Sie enthält nur die Kategorien und die Formeln. Du trägst deine eigenen Beträge ein, so gibt es keine Zahlen, die nicht zu dir passen oder veralten.",
  },
];

const premiumsFaq = [
  {
    question: "Wie bildest du eine Rückstellung für die Prämienerhöhung?",
    answer:
      "Nimm die heutige Prämie, rechne die bekannte Erhöhung dazu. Die monatliche Differenz setzt du sofort auf die Linie, oder du multiplizierst sie mit den Monaten bis Januar. Der Jahresbetrag bleibt gleich: du verteilst ihn nur.",
  },
  {
    question: "Wie hoch ist die mittlere Krankenkassenprämie 2027?",
    answer:
      "412 CHF im Monat über alle Altersgruppen und 338.80 CHF für 19- bis 25-Jährige, laut Bundesamt für Gesundheit. Die Erhöhung gegenüber 2026 beträgt 5,0 %.",
  },
  {
    question:
      "Musst du die Krankenkasse wechseln, um die Erhöhung aufzufangen?",
    answer:
      "Nicht unbedingt. Ein Wechsel kann helfen, aber diese Seite behandelt die Rückstellung in deiner Planung, damit Januar keine Überraschung wird.",
  },
];

function ComparisonArticle() {
  return (
    <>
      <p>
        <strong>Kurz gesagt:</strong> Die beste Budget-App für die Schweiz hängt
        davon ab, was du tun willst. Das Jahr ohne Bank planen: Pulpe. Das
        Haushaltsbudget führen: BudgetCH. Auszüge importieren: BudgetHub. Konten
        synchronisieren: Finch. Die ersten drei gibt es auf Deutsch, alle
        rechnen in Franken.
      </p>
      <p>
        Dieser Vergleich 2027 stellt zehn Apps an dieselben Kriterien: echter
        Preis, Sprachen, Schweizer Franken und Bankanbindung. Zu jeder App
        steht, für wen sie gemacht ist und wo ihre Grenze liegt, auch bei Pulpe.
        Ich habe Pulpe entwickelt. Deshalb führt jede Zahl unten zur Website der
        jeweiligen App.
      </p>

      <h2>Die zehn Apps im Vergleich</h2>
      <p>
        Die Preise stammen von den offiziellen Seiten oder aus dem Schweizer App
        Store, nachgelesen am 6. Dezember 2026. Wo eine Seite zu einem Punkt
        nichts sagt, steht «nicht geprüft» statt einer Vermutung.
      </p>
      <BudgetAppsComparison locale="de" />

      <h2>Mit oder ohne Bankanbindung?</h2>
      <p>
        Eine Bankensynchronisation erspart dir das Erfassen, gibt der App aber
        Zugriff auf deine Konten und zeigt nur, was schon passiert ist. Ohne
        Anbindung trägst du selbst ein, was zählt. Das ist am Anfang langsamer
        und bringt dich oft erst dazu, deine Ausgaben wirklich anzuschauen.
      </p>
      <p>
        In der Schweiz ist die Synchronisation weniger verbreitet als in
        Deutschland oder den USA. Finch deckt UBS, PostFinance, Revolut und Wise
        ab, bei Raiffeisen aber nur die Eingabe von Hand. YNAB nennt keinen
        Direktimport für Schweizer Banken. Ist deine Bank nicht dabei, erspart
        dir eine App für die Eingabe von Hand eine Enttäuschung.
      </p>

      <h2>Den Monat verfolgen oder das Jahr planen?</h2>
      <p>
        Die meisten Apps zeigen dir, was du diesen Monat schon ausgegeben hast.
        In der Schweiz kommen die grossen Beträge aber selten jeden Monat:
        Steuern, Krankenkassenprämien, die im Januar steigen, die
        Serafe-Rechnung, Sommerferien, die Säule 3a am Jahresende.
      </p>
      <p>
        Überraschen dich diese Monate, nimm eine App, die das Jahr
        vorausrechnet. In Pulpe erfasst du einen normalen Monat, legst diese
        Ausgaben in die richtigen Monate und siehst sofort, was dir im März oder
        im Dezember bleibt. Willst du vor allem verstehen, wohin dein Geld
        gegangen ist, helfen dir BudgetHub, Finch oder Wallet mehr.
      </p>

      <h2>Was Pulpe nicht kann</h2>
      <p>
        Pulpe verbindet sich mit keiner Bank, importiert keine Auszüge und
        verwaltet noch kein gemeinsames Budget für Paare. Die iPhone-App und die
        Web-App sind verfügbar, die Android-App ist im Test. Ich führe das
        Projekt allein: Es ist gratis, ohne Werbung und ohne Abo, und der
        Quellcode ist öffentlich. Brauchst du Import oder Synchronisation, nimm
        das Tool, das es kann. Dafür ist die Tabelle da.
      </p>

      <DeRelatedGuides slugs={[DE_NO_BANK_SLUG, DE_PREMIUMS_SLUG]} />
    </>
  );
}

function PremiumsArticle() {
  return (
    <>
      <p>
        Eine Prämienerhöhung verteilst du auf die Monate, die vor Januar noch
        bleiben. Der Jahresbetrag bleibt gleich: du entscheidest nur, wann du
        ihn zurücklegst.
      </p>
      <p>
        Für 2027 steigt die mittlere Prämie der obligatorischen
        Krankenversicherung auf{" "}
        <mark className="marker-highlight tabular-nums">412&nbsp;CHF</mark> im
        Monat über alle Altersgruppen und auf{" "}
        <mark className="marker-highlight tabular-nums">338.80&nbsp;CHF</mark>{" "}
        für 19- bis 25-Jährige. Das sind <strong>+5,0&nbsp;%</strong> im Schnitt
        und <strong>+4,8&nbsp;%</strong> für junge Erwachsene, laut{" "}
        <a
          href="https://www.bag.admin.ch/de/newnsb/BfuGvedj0OOX"
          target="_blank"
          rel="noopener noreferrer"
        >
          Medienmitteilung des Bundesamts für Gesundheit vom 29.09.2026
        </a>
        .
      </p>

      <h2>So bildest du die Rückstellung</h2>
      <p>
        Nimm deine heutige Prämie. Rechne die bekannte Erhöhung dazu. Die
        monatliche Differenz setzt du sofort auf die Linie, wie die Miete. Wenn
        du bis Januar glättest, multiplizierst du diesen Betrag mit den
        restlichen Monaten: das ist die Summe zum Verteilen.
      </p>
      <p>
        Beispiel: deine Prämie steigt von{" "}
        <strong className="tabular-nums">380&nbsp;CHF</strong> auf{" "}
        <strong className="tabular-nums">397&nbsp;CHF</strong>, also{" "}
        <strong className="tabular-nums">17&nbsp;CHF</strong> mehr im Monat.
        Startest du im September, bleiben vier Monate. 17 × 4 ={" "}
        <strong className="tabular-nums">68&nbsp;CHF</strong> zum Verteilen,
        oder du setzt ab sofort 17&nbsp;CHF mehr auf die Linie. Dann siehst du
        das Verfügbar zum Ausgeben von Oktober bis Dezember schon mit dem
        Januar-Niveau.
      </p>
      <p>
        Dasselbe gilt für Steuern: eine bekannte Ausgabe, im Voraus gesetzt,
        statt einer Rechnung, die auf einmal kommt.
      </p>

      <h2>Grenzen dieser Seite</h2>
      <p>
        Prämienverbilligung und Priminfo sind nützlich, wenn du subventioniert
        wirst oder die Kasse vergleichen willst. Diese Seite behandelt nur die
        Rückstellung in deiner Planung.
      </p>

      <h2>Die Prämie in Pulpe</h2>
      <p>
        In Pulpe ist die Prämie ein wiederkehrender Planposten. Passt du den
        Betrag an, rechnen die nächsten Monate neu. Du siehst das Verfügbar zum
        Ausgeben von Januar, ohne auf Januar zu warten.
      </p>

      <DeRelatedGuides slugs={[DE_COMPARISON_SLUG]} />
    </>
  );
}

function articleFor(slug: string) {
  if (slug === DE_COMPARISON_SLUG) {
    return { faq: comparisonFaq, body: <ComparisonArticle /> };
  }
  if (slug === DE_HOW_TO_SLUG) {
    return {
      faq: budgetHowToFaq,
      body: (
        <>
          <BudgetHowToArticle
            templateHref={localizedPath(
              "de",
              `${DE_ADVICE_SECTION_PATH}/${DE_TEMPLATE_SLUG}`,
            )}
          />
          <DeRelatedGuides
            slugs={[DE_TEMPLATE_SLUG, DE_PREMIUMS_SLUG, DE_COMPARISON_SLUG]}
          />
        </>
      ),
    };
  }
  if (slug === DE_TEMPLATE_SLUG) {
    return {
      faq: templateFaq,
      body: (
        <>
          <TemplateArticle locale="de" />
          <DeRelatedGuides slugs={[DE_HOW_TO_SLUG, DE_NO_BANK_SLUG]} />
        </>
      ),
    };
  }
  if (slug === DE_NO_BANK_SLUG) {
    return {
      faq: noBankFaq,
      body: (
        <>
          <NoBankArticle
            comparisonHref={localizedPath(
              "de",
              `${DE_ADVICE_SECTION_PATH}/${DE_COMPARISON_SLUG}`,
            )}
          />
          <DeRelatedGuides slugs={[DE_COMPARISON_SLUG, DE_PREMIUMS_SLUG]} />
        </>
      ),
    };
  }
  if (slug === DE_PREMIUMS_SLUG) {
    return { faq: premiumsFaq, body: <PremiumsArticle /> };
  }
  return null;
}

export default async function DeBudgetGuidePage({ params }: GuidePageParams) {
  const { lang, slug } = await params;
  const guide = resolveDeGuide(lang, slug);
  const article = articleFor(guide.slug);
  if (!article) notFound();

  return (
    <ArticleLayout
      guide={guide}
      faq={article.faq}
      dict={await getDictionary("de")}
      chrome={DE_GUIDE_CHROME}
    >
      {article.body}
    </ArticleLayout>
  );
}

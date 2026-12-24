import type { Article } from "../guides";
import { BudgetAppsComparison } from "../BudgetAppsComparison";

const faq = [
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

const article: Article = {
  faq,
  related: [
    "budget-app-ohne-bankverbindung",
    "krankenkassenpraemien-budgetieren",
  ],
  body: (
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
    </>
  ),
};

export default article;

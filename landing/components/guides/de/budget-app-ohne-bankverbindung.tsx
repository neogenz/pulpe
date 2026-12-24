import { type Article, guidePath } from "../guides";
import { DE_COMPARISON_SLUG } from "../guides.de";
import Link from "next/link";
import { BudgetAppsComparison } from "../BudgetAppsComparison";
import { NO_BANK_APPS } from "../budgetApps";

const faq = [
  {
    question:
      "Welche Budget-App funktioniert in der Schweiz ohne Bankverbindung?",
    answer:
      "Pulpe, BudgetCH, MoneyControl, Finudy und Goodbudget funktionieren mit Eingabe von Hand. BudgetHub importiert Dateien (CSV, camt.053, PDF), ohne sich mit deiner Bank zu verbinden. Pulpe und BudgetCH sind gratis und ohne Abo.",
  },
  {
    question: "Ist ein Budget ohne Bankverbindung ungenauer?",
    answer:
      "Nicht für die Planung. Entscheidend sind die wiederkehrenden Beträge (Miete, Prämien, Steuern) und die grossen Ausgaben, und die kennst du vor deiner Bank. Eine Synchronisation hilft vor allem, kleine vergangene Ausgaben nachzuschauen.",
  },
  {
    question: "Wie viel Zeit kostet die Eingabe von Hand?",
    answer:
      "Im ersten Monat eine halbe Stunde, um Einnahmen und Fixkosten zu erfassen. Danach ein paar Minuten pro Woche für die Ausgaben, die aus dem Rahmen fallen.",
  },
  {
    question: "Kann Pulpe meine Kontoauszüge importieren?",
    answer:
      "Nein. Pulpe verbindet sich mit keiner Bank und importiert keine Auszüge. Willst du eine CSV- oder camt.053-Datei importieren, kann das BudgetHub.",
  },
];

const article: Article = {
  faq,
  related: ["beste-budget-app-schweiz", "krankenkassenpraemien-budgetieren"],
  body: (
    <>
      <p>
        <strong>Kurz gesagt:</strong> Ja, du kannst dein Budget in der Schweiz
        ohne Bankverbindung führen. Pulpe, BudgetCH, MoneyControl, Finudy und
        Goodbudget funktionieren mit Eingabe von Hand, BudgetHub mit
        Dateiimport. Pulpe und BudgetCH sind gratis und ohne Abo.
      </p>
      <p>
        Diese Seite vergleicht die sechs Apps, die keinen Zugang zu deiner Bank
        verlangen, mit Preisen, geprüft am 6. Dezember 2026. Danach zeigt sie,
        wie du ein Budget von Hand führst, ohne deine Abende damit zu
        verbringen.
      </p>

      <h2>Warum ohne Bankverbindung</h2>
      <ul>
        <li>
          <strong>Deine Konten bleiben zu. </strong>Keine App liest deine
          Bewegungen oder behält einen Zugang zu deiner Bank.
        </li>
        <li>
          <strong>Deine Bank muss nicht unterstützt sein. </strong>In der
          Schweiz hängt die Synchronisation von jeder Bank ab: Eine App kann UBS
          oder PostFinance abdecken und deine Kantonalbank nicht.
        </li>
        <li>
          <strong>Du schaust nach vorne, nicht zurück. </strong>Eine
          Synchronisation zeigt, was schon weg ist. Um zu wissen, was im März
          bleibt, musst du Steuern, Prämien und Ferien ohnehin selbst einplanen.
        </li>
      </ul>

      <h2>Die sechs Apps ohne Bankverbindung</h2>
      <BudgetAppsComparison
        locale="de"
        apps={NO_BANK_APPS}
        caption="Budget-Apps für die Schweiz ohne Bankverbindung"
      />

      <h2>Das Budget von Hand führen, zehn Minuten pro Woche</h2>
      <p>
        Nehmen wir einen Nettolohn von 6’000 CHF, eine Miete von 1’800 CHF und
        eine Krankenkassenprämie von 420 CHF. Diese Routine reicht:
      </p>
      <ol>
        <li>
          <strong>Setz deinen normalen Monat einmal. </strong>Einnahmen, Miete,
          Prämien, Abos, geplantes Sparen. Diese Beträge wiederholen sich jeden
          Monat von selbst.
        </li>
        <li>
          <strong>Leg unregelmässige Ausgaben in ihren Monat. </strong>
          Steuerraten, Serafe-Abgabe, Sommerferien, Weihnachtsgeschenke: Jede
          kommt in den Monat, in dem sie bezahlt wird.
        </li>
        <li>
          <strong>Notier, was aus dem Rahmen fällt. </strong>Die Garage, ein
          Zugbillett, ein Ausgang: nicht jeden Kaffee, nur was deinen Monat
          verändert.
        </li>
        <li>
          <strong>Schau einmal pro Woche aufs Verfügbare. </strong>Fällt der
          März unter null, weisst du es im Januar, nicht im März.
        </li>
      </ol>
      <p>
        In Pulpe läuft es genau so: Du erfasst den normalen Monat, planst die
        unregelmässigen Ausgaben ein, und die App rechnet aus, was dir in jedem
        Monat des Jahres bleibt.
      </p>

      <h2>Wann sich eine Bankensynchronisation lohnt</h2>
      <p>
        Willst du vor allem verstehen, wohin dein Geld im Alltag geht, und ist
        deine Bank abgedeckt, spart dir eine Synchronisation Zeit. Finch
        synchronisiert mehrere Schweizer Banken, zwei Verbindungen sind gratis.
        Der{" "}
        <Link href={guidePath("de", DE_COMPARISON_SLUG)}>
          Vergleich der zehn Apps
        </Link>{" "}
        zeigt diese Optionen im Detail.
      </p>
    </>
  ),
};

export default article;

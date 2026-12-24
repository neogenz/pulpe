import { type Article, guidePath } from "../guides";
import { DE_TEMPLATE_SLUG } from "../guides.de";
import Link from "next/link";

const faq = [
  {
    question: "Funktioniert die 50/30/20-Regel in der Schweiz?",
    answer:
      "Teilweise. Sie teilt das Nettoeinkommen in 50 % für Bedürfnisse, 30 % für Wünsche und 20 % fürs Sparen. In der Schweiz nehmen Miete, Krankenkasse und Steuern oft schon einen grossen Teil weg, vor allem in teuren Regionen. Übernimm die Idee, einen festen Sparbetrag im Voraus, und passe die Prozente an deine Lage an.",
  },
  {
    question: "Wie plane ich die Steuern im Budget?",
    answer:
      "Wirst du nicht an der Quelle besteuert, leg jeden Monat einen Betrag zurück, zum Beispiel einen Zwölftel der letzten Steuerrechnung, auf ein separates Konto. So wird die Steuerrechnung eine geplante Ausgabe wie jede andere. Wird die Steuer direkt vom Lohn abgezogen, fällt diese Rückstellung weg.",
  },
  {
    question: "Welche App hilft beim Budget in der Schweiz?",
    answer:
      "Pulpe ist dafür gemacht: Du erfasst Einnahmen, geplante Ausgaben und Sparen, und die App rechnet für jeden Monat des Jahres aus, was dir zum Ausgeben bleibt. Gratis, ohne Werbung und ohne Bankverbindung. Die Methode dieser Anleitung funktioniert aber auch mit Papier oder Excel.",
  },
];

const article: Article = {
  faq,
  related: [
    "budget-vorlage-excel-schweiz",
    "krankenkassenpraemien-budgetieren",
    "beste-budget-app-schweiz",
  ],
  body: (
    <>
      <p>
        Um in der Schweiz ein Budget zu erstellen, gehst du von deinem
        monatlichen Nettolohn aus, listest die geplanten Ausgaben auf (Miete,
        Krankenkasse, Steuern, Abos), legst fest, was du sparst, und schaust,
        was bleibt: das Geld für den Alltag. Danach machst du dasselbe für jeden
        Monat des Jahres, weil Steuern, Prämien und Ferien nicht jeden Monat
        gleich anfallen.
      </p>
      <p>
        Diese Anleitung zeigt die Methode in vier Schritten, mit Schweizer
        Zahlen und einem vollständigen Beispiel. Sie funktioniert auf Papier, in
        Excel oder in einer App. Entscheidend ist, dass du sie jeden Monat
        anwendest.
      </p>

      <h2>In vier Schritten zum eigenen Budget</h2>
      <ol>
        <li>
          <strong>Einnahmen erfassen. </strong>Dein Nettolohn und alles, was
          dazukommt: 13. Monatslohn, Bonus, Nebeneinkommen. Schwankt dein
          Einkommen, nimm den tiefsten Betrag der letzten Monate. Eine positive
          Überraschung ist besser als das Gegenteil.
        </li>
        <li>
          <strong>Geplante Ausgaben auflisten. </strong>Zuerst die Ausgaben, die
          jeden Monat wiederkommen: Miete, Krankenkasse, Handy, ÖV. Dann die
          Ausgaben, die nur in bestimmten Monaten anfallen: Steuern, Ferien,
          Weihnachtsgeschenke. Hier liegen die meisten Budgets daneben. Diese
          Beträge kennst du im Voraus, jeder verdient eine eigene Zeile.
        </li>
        <li>
          <strong>Sparbetrag festlegen. </strong>Bestimme den Betrag, bevor du
          ausgibst, statt zu schauen, was Ende Monat übrig bleibt. Überweise
          ihn, sobald der Lohn da ist, auf ein separates Konto, das du im Alltag
          nicht anrührst.
        </li>
        <li>
          <strong>Schauen, was bleibt. </strong>Einnahmen minus geplante
          Ausgaben minus Sparen: Der Rest deckt Einkäufe, Ausgang und
          Unvorhergesehenes. Das ist die einzige Zahl, die du dir im Alltag
          merken musst. Solange sie positiv ist, hält dein Monat.
        </li>
      </ol>

      <h2>Was das Leben in der Schweiz kostet</h2>
      <p>Drei Richtwerte, um dein Budget einzuordnen:</p>
      <ul>
        <li>
          Der Schweizer Medianlohn bei Vollzeit beträgt{" "}
          <mark className="marker-highlight">7’024&nbsp;CHF brutto </mark>pro
          Monat, laut der{" "}
          <a
            href="https://dam-api.bfs.admin.ch/hub/api/dam/assets/36195848/master"
            target="_blank"
            rel="noopener noreferrer"
          >
            Lohnstrukturerhebung 2024 des Bundesamts für Statistik
          </a>
          .
        </li>
        <li>
          Die mittlere Prämie der obligatorischen Krankenversicherung steigt
          2027 auf{" "}
          <mark className="marker-highlight">412&nbsp;CHF pro Monat</mark>, laut
          der{" "}
          <a
            href="https://www.bag.admin.ch/de/newnsb/BfuGvedj0OOX"
            target="_blank"
            rel="noopener noreferrer"
          >
            Medienmitteilung des Bundesamts für Gesundheit
          </a>
          .
        </li>
        <li>
          Die{" "}
          <a
            href="https://budgetberatung.ch/wohnen"
            target="_blank"
            rel="noopener noreferrer"
          >
            Budgetberatung Schweiz
          </a>{" "}
          empfiehlt, für Wohnkosten inklusive Nebenkosten{" "}
          <mark className="marker-highlight">
            höchstens einen Viertel des Nettoeinkommens
          </mark>{" "}
          einzusetzen.
        </li>
      </ul>
      <p>
        Dazu kommen Ausgaben, die man leicht vergisst: die Serafe-Abgabe, die
        Arztkosten unter der Franchise, die Hausratversicherung oder die
        Steuern, die von Kanton zu Kanton stark schwanken. Keine ist allein
        riesig. Zusammen erklären sie, warum ein Budget «im Kopf» immer knapper
        endet als gedacht.
      </p>
      <p>So sehen die vier Schritte bei 5’000&nbsp;CHF netto im Monat aus:</p>
      <div
        className="table-scroll"
        role="region"
        aria-label="Beispielbudget"
        tabIndex={0}
      >
        <table>
          <caption className="sr-only">
            Beispielbudget für 5’000&nbsp;CHF netto im Monat
          </caption>
          <thead>
            <tr>
              <th scope="col">Posten</th>
              <th scope="col">Betrag</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Nettolohn</td>
              <td>5’000&nbsp;CHF</td>
            </tr>
            <tr>
              <td>Miete</td>
              <td>1’400&nbsp;CHF</td>
            </tr>
            <tr>
              <td>Krankenkasse</td>
              <td>400&nbsp;CHF</td>
            </tr>
            <tr>
              <td>Rückstellung Steuern</td>
              <td>550&nbsp;CHF</td>
            </tr>
            <tr>
              <td>ÖV und Abos</td>
              <td>250&nbsp;CHF</td>
            </tr>
            <tr>
              <td>Sparen</td>
              <td>500&nbsp;CHF</td>
            </tr>
            <tr>
              <td>
                <strong>Bleibt zum Ausgeben</strong>
              </td>
              <td>
                <strong>1’900&nbsp;CHF</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Diese 1’900&nbsp;CHF decken den ganzen Alltag des Monats. Und wenn deine
        Steuern nicht an der Quelle abgezogen werden, erspart dir die monatliche
        Rückstellung die schmerzhafte Rechnung.
      </p>

      <h2>Wie viel jeden Monat sparen?</h2>
      <p>
        Ein einfacher Richtwert:{" "}
        <mark className="marker-highlight">
          10 bis 20&nbsp;% des Nettoeinkommens
        </mark>
        . Beginne mit einem Notgroschen für{" "}
        <strong>drei Monate Ausgaben</strong>, spare danach auf Ziele: Ferien,
        Fahrausweis, Umzug. Liegen 10&nbsp;% diesen Monat nicht drin, spar
        weniger, aber spar etwas. Die Regelmässigkeit zählt mehr als der
        perfekte Prozentsatz.
      </p>
      <p>
        Wenn du berechtigt bist, kannst du Einzahlungen in die{" "}
        <a
          href="https://www.ch.ch/de/arbeit/altersvorsorge/3-saule--private-vorsorge-/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Säule 3a
        </a>{" "}
        bis zur Jahresgrenze von den Steuern abziehen. Halte den Notgroschen
        aber verfügbar: Das Geld in der Säule 3a kannst du nicht frei beziehen.
      </p>

      <h2>Warum das ganze Jahr planen?</h2>
      <p>
        Ein einzelnes Monatsbudget sagt dir, ob dieser Monat aufgeht, nicht ob
        das Jahr aufgeht. In der Schweiz ballen sich die grossen Ausgaben: die
        Steuern bei den Raten, die Franchise, wenn du krank bist, die Ferien im
        Sommer. Schaust du nur auf den laufenden Monat, wirkt jede davon wie
        eine Überraschung. In der Jahresansicht sind es einfach andere Monate.
      </p>
      <p>
        Der 13. Monatslohn funktioniert gleich, nur umgekehrt: ein anderer
        Monat, den du im Voraus den Steuern oder den Ferien zuteilen kannst.
      </p>
      <p>
        Genau das macht Pulpe: Du erfasst deinen normalen Monat einmal, passt
        die Monate an, die anders sind, und siehst Monate im Voraus, was dir im
        Juli oder im Dezember bleibt. Ohne Bankverbindung. Lieber mit Excel? Die
        kostenlose{" "}
        <Link href={guidePath("de", DE_TEMPLATE_SLUG)}>
          Budget-Vorlage für die Schweiz
        </Link>{" "}
        hat dieselbe Struktur.
      </p>
    </>
  ),
};

export default article;

import type { Article } from "../guides";

const faq = [
  {
    question: "Wie bildest du eine Rückstellung für die Prämienerhöhung?",
    answer:
      "Nimm die heutige Prämie, rechne die bekannte Erhöhung dazu. Die monatliche Differenz setzt du sofort auf die Linie, oder du multiplizierst sie mit den Monaten bis Januar. Der Jahresbetrag bleibt gleich: du verteilst ihn nur.",
  },
  {
    question: "Wie hoch ist die mittlere Krankenkassenprämie 2027?",
    answer:
      "412 CHF im Monat über alle Altersgruppen und 338.80 CHF für 19- bis 25-Jährige, laut Bundesamt für Gesundheit. Die Erhöhung gegenüber 2026 beträgt 5,0 %.",
  },
  {
    question:
      "Musst du die Krankenkasse wechseln, um die Erhöhung aufzufangen?",
    answer:
      "Nicht unbedingt. Ein Wechsel kann helfen, aber diese Seite behandelt die Rückstellung in deiner Planung, damit Januar keine Überraschung wird.",
  },
];

const article: Article = {
  faq,
  related: ["beste-budget-app-schweiz"],
  body: (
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
    </>
  ),
};

export default article;

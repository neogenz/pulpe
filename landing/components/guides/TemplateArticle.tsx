import { Download } from "lucide-react";
import { Button } from "@/components/ui";
import type { GuideLocale } from "./chrome";

// The files are built by scripts/generate-budget-templates.py.
const COPY = {
  fr: {
    file: "/downloads/modele-budget-annuel-suisse-2027.xlsx",
    answer:
      "Voici un modèle de budget Excel gratuit, pensé pour la Suisse : douze mois côte à côte, en francs, avec les dépenses qui ne tombent pas chaque mois (impôts, franchise, Serafe, vacances, 3e pilier). Tu le télécharges sans inscription, il s’ouvre dans Excel, Numbers ou Google Sheets.",
    download: "Télécharger le modèle Excel (gratuit)",
    meta: "Fichier .xlsx · français · sans inscription · sans macro",
    insideHeading: "Ce que contient le modèle",
    inside: [
      "Une feuille « Budget 2027 » avec janvier à décembre en colonnes, un total annuel et une moyenne par mois.",
      "Quatre blocs : revenus (13e salaire compris), dépenses fixes, dépenses irrégulières et épargne.",
      "Une ligne « Reste du mois » qui passe en rouge quand un mois est dans le négatif, et un reste cumulé sur l’année.",
      "Une feuille « Mode d’emploi » en cinq étapes.",
    ],
    note: "Le fichier ne contient aucun montant : tu y mets tes propres chiffres, rien n’est pré-rempli ni à mettre à jour.",
    stepsHeading: "Remplir le modèle en cinq étapes",
    steps: [
      "Saisis ton salaire net dans chaque mois, et le 13e salaire dans le mois où il tombe (souvent novembre ou décembre).",
      "Note les dépenses fixes : loyer, prime maladie, téléphone, transports, courses.",
      "Place les dépenses irrégulières dans le mois où tu les paies : acomptes d’impôts, Serafe, vacances, cadeaux, dentiste.",
      "Fixe ce que tu veux épargner chaque mois, 3e pilier compris.",
      "Regarde la ligne « Reste du mois ». Si un mois est rouge, déplace ou répartis une dépense avant d’y arriver.",
    ],
    sheetsHeading: "L’ouvrir dans Google Sheets ou Numbers",
    sheets:
      "Dans Google Sheets, ouvre Fichier, puis Importer, et choisis le fichier téléchargé. Sur Mac ou iPhone, Numbers l’ouvre directement. Les formules restent actives dans les deux cas.",
    pulpeHeading: "La même chose sans tableur",
    pulpe:
      "Un tableur demande de tenir les formules et de recopier les montants chaque année. Pulpe fait le même travail sur le web, sur iPhone et sur Android, gratuitement : tu poses ton mois type, tu places les dépenses irrégulières, et l’app recalcule ce qu’il te restera chaque mois. Sans connexion bancaire, sans abonnement.",
  },
  de: {
    file: "/downloads/budget-vorlage-schweiz-2027.xlsx",
    answer:
      "Hier ist eine kostenlose Budget-Vorlage für Excel, gemacht für die Schweiz: zwölf Monate nebeneinander, in Franken, mit den Ausgaben, die nicht jeden Monat kommen (Steuern, Franchise, Serafe, Ferien, Säule 3a). Du lädst sie ohne Anmeldung herunter, sie läuft in Excel, Numbers und Google Sheets.",
    download: "Excel-Vorlage herunterladen (gratis)",
    meta: "Datei .xlsx · Deutsch · ohne Anmeldung · ohne Makros",
    insideHeading: "Was in der Vorlage steckt",
    inside: [
      "Ein Blatt «Jahresbudget 2027» mit Januar bis Dezember in Spalten, Jahrestotal und Durchschnitt pro Monat.",
      "Vier Blöcke: Einnahmen (mit 13. Monatslohn), fixe Ausgaben, unregelmässige Ausgaben und Sparen.",
      "Eine Zeile «Bleibt im Monat», die rot wird, wenn ein Monat ins Minus fällt, und ein kumulierter Betrag fürs ganze Jahr.",
      "Ein Blatt «Anleitung» in fünf Schritten.",
    ],
    note: "Die Datei enthält keine Beträge: Du trägst deine eigenen Zahlen ein, nichts ist vorausgefüllt oder muss aktualisiert werden.",
    stepsHeading: "Die Vorlage in fünf Schritten ausfüllen",
    steps: [
      "Trag deinen Nettolohn in jeden Monat ein, den 13. Monatslohn in den Monat, in dem er kommt (oft November oder Dezember).",
      "Erfasse die fixen Ausgaben: Miete, Krankenkassenprämie, Handy, ÖV, Lebensmittel.",
      "Setz die unregelmässigen Ausgaben in den Monat, in dem du sie bezahlst: Steuerraten, Serafe, Ferien, Geschenke, Zahnarzt.",
      "Leg fest, was du jeden Monat sparen willst, Säule 3a inklusive.",
      "Schau auf die Zeile «Bleibt im Monat». Ist ein Monat rot, verschieb oder verteil eine Ausgabe, bevor er kommt.",
    ],
    sheetsHeading: "In Google Sheets oder Numbers öffnen",
    sheets:
      "In Google Sheets öffnest du Datei, dann Importieren, und wählst die heruntergeladene Datei. Auf Mac oder iPhone öffnet Numbers sie direkt. Die Formeln bleiben in beiden Fällen aktiv.",
    pulpeHeading: "Dasselbe ohne Tabelle",
    pulpe:
      "Eine Tabelle verlangt, dass du die Formeln pflegst und die Beträge jedes Jahr neu abschreibst. Pulpe erledigt dasselbe im Web, auf dem iPhone und auf Android, kostenlos: Du erfasst deinen normalen Monat, planst die unregelmässigen Ausgaben ein, und die App rechnet aus, was dir jeden Monat bleibt. Ohne Bankverbindung, ohne Abo.",
  },
  it: {
    file: "/downloads/modello-budget-annuale-svizzera-2027.xlsx",
    answer:
      "Ecco un modello di budget Excel gratuito, pensato per la Svizzera: dodici mesi affiancati, in franchi, con le spese che non arrivano ogni mese (imposte, franchigia, Serafe, vacanze, pilastro 3a). Lo scarichi senza registrazione e si apre in Excel, Numbers o Google Sheets.",
    download: "Scarica il modello Excel (gratis)",
    meta: "File .xlsx · italiano · senza registrazione · senza macro",
    insideHeading: "Cosa contiene il modello",
    inside: [
      "Un foglio «Budget 2027» con i mesi da gennaio a dicembre in colonna, un totale annuo e una media mensile.",
      "Quattro blocchi: entrate (tredicesima compresa), spese fisse, spese irregolari e risparmio.",
      "Una riga «Resto del mese» che diventa rossa quando un mese va in negativo, e un resto cumulato sull’anno.",
      "Un foglio «Istruzioni» in cinque passi.",
    ],
    note: "Il file non contiene importi: inserisci le tue cifre, niente è precompilato né da aggiornare.",
    stepsHeading: "Compilare il modello in cinque passi",
    steps: [
      "Inserisci il salario netto in ogni mese e la tredicesima nel mese in cui arriva (spesso novembre o dicembre).",
      "Annota le spese fisse: affitto, premio cassa malati, telefono, trasporti, spesa alimentare.",
      "Metti le spese irregolari nel mese in cui le paghi: acconti d’imposta, Serafe, vacanze, regali, dentista.",
      "Decidi quanto vuoi risparmiare ogni mese, pilastro 3a compreso.",
      "Guarda la riga «Resto del mese». Se un mese è rosso, sposta o distribuisci una spesa prima che arrivi.",
    ],
    sheetsHeading: "Aprirlo in Google Sheets o Numbers",
    sheets:
      "In Google Sheets apri File, poi Importa, e scegli il file scaricato. Su Mac o iPhone Numbers lo apre direttamente. Le formule restano attive in entrambi i casi.",
    pulpeHeading: "La stessa cosa senza foglio di calcolo",
    pulpe:
      "Un foglio di calcolo chiede di curare le formule e ricopiare gli importi ogni anno. Pulpe fa lo stesso lavoro sul web, su iPhone e su Android, gratis: imposti il mese tipo, metti le spese irregolari, e l’app ricalcola quanto ti resterà ogni mese. Senza collegamento bancario, senza abbonamento.",
  },
} as const;

export function TemplateArticle({ locale }: { locale: GuideLocale }) {
  const copy = COPY[locale];
  return (
    <>
      <p>{copy.answer}</p>
      <div className="my-8 flex flex-col items-start gap-2">
        <Button href={copy.file} download className="guide-download gap-2">
          <Download aria-hidden="true" size={20} />
          {copy.download}
        </Button>
        <span className="text-sm text-text-secondary">{copy.meta}</span>
      </div>

      <h2>{copy.insideHeading}</h2>
      <ul>
        {copy.inside.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>{copy.note}</p>

      <h2>{copy.stepsHeading}</h2>
      <ol>
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      <h2>{copy.sheetsHeading}</h2>
      <p>{copy.sheets}</p>

      <h2>{copy.pulpeHeading}</h2>
      <p>{copy.pulpe}</p>
    </>
  );
}

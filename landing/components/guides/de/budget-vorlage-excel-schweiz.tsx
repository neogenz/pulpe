import type { Article } from "../guides";
import { TemplateArticle } from "../TemplateArticle";

const faq = [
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

const article: Article = {
  faq,
  related: ["budget-erstellen-schweiz", "budget-app-ohne-bankverbindung"],
  body: (
    <>
      <TemplateArticle locale="de" />
    </>
  ),
};

export default article;

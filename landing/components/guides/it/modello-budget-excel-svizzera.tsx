import type { Article } from "../guides";
import { TemplateArticle } from "../TemplateArticle";

const faq = [
  {
    question: "Il modello di budget Excel è davvero gratuito?",
    answer:
      "Sì. Lo scarichi senza account né indirizzo e-mail e puoi modificarlo come vuoi.",
  },
  {
    question: "Funziona senza Excel?",
    answer:
      "Sì. Si apre in Google Sheets (File, poi Importa), in Numbers su Mac e iPhone e in LibreOffice. Le formule restano attive.",
  },
  {
    question: "Perché un budget su dodici mesi invece di un budget mensile?",
    answer:
      "Perché in Svizzera diverse spese grosse arrivano solo una o poche volte all’anno: imposte, franchigia, Serafe, vacanze. Su dodici colonne vedi quale mese sarà stretto prima che arrivi.",
  },
];

const article: Article = {
  faq,
  related: ["migliore-app-budget-svizzera"],
  body: (
    <>
      <TemplateArticle locale="it" />
    </>
  ),
};

export default article;

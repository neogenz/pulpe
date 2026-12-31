import type { Article } from "../guides";
import { ComparisonTable } from "../ComparisonTable";

const faq = [
  {
    question: "Pulpe et BudgetCH sont-elles toutes les deux gratuites ?",
    answer:
      "Oui. Le prix ne départage pas. BudgetCH est porté par Budget-conseil Suisse, une association. Pulpe est un projet solo open source.",
  },
];

const article: Article = {
  faq,
  related: ["meilleure-app-budget-suisse", "pulpe-vs-budgethub"],
  calculator: true,
  body: (
    <>
      <p>
        Choisis BudgetCH si tu veux un outil associatif pour noter les dépenses
        du ménage. Choisis Pulpe si tu veux voir les mois suivants avant qu’ils
        n’arrivent. Les deux sont gratuites. Ce n’est pas un match de prix.
      </p>
      <p>
        Budget-conseil Suisse publie BudgetCH depuis des années, en français,
        avec un serveur en Suisse. C’est un appui sérieux. Pulpe est plus
        récente, tournée vers la projection annuelle, avec une app sur iPhone et
        Android.
      </p>

      <ComparisonTable
        caption="Pulpe comparée à BudgetCH"
        headers={["Critère", "Pulpe", "BudgetCH"]}
        rows={[
          ["Prix", "Gratuit, sans plafond", "Gratuit (associatif)"],
          ["Éditeur", "Projet solo, code public", "Budget-conseil Suisse"],
          ["Langue", "FR, EN, DE, IT", "Français"],
          ["Plateforme", "Web, iPhone et Android", "App mobile"],
          ["Banque", "Non", "Non"],
          ["Angle", "Planifier l’année", "Suivre le mois du ménage"],
          ["Foyer partagé", "—", "Même compte pour la famille"],
        ]}
      />

      <h2>Quand BudgetCH est le meilleur choix</h2>
      <p>
        Tu vis à plusieurs, tu veux que chacun note ses dépenses, et tu te
        reconnais dans les postes «&nbsp;fixes / variables&nbsp;» de
        Budget-conseil. L’app est pensée pour ça. Pulpe n’a pas de budget
        partagé&nbsp;: si c’est le besoin, BudgetCH gagne, clairement.
      </p>

      <h2>Quand Pulpe est le meilleur choix</h2>
      <p>
        Tu veux placer les impôts, les vacances et une grosse dépense dans les
        mois concernés, puis voir le disponible qui reste. BudgetCH t’aide à
        tenir le mois. Pulpe t’aide à voir si l’année tient.
      </p>
      <p>
        Pulpe est plus jeune, sans synchro, sans mode famille. Ce n’est pas un
        détail&nbsp;: si tu as besoin de ces trois choses, ce n’est pas encore
        l’outil.
      </p>
    </>
  ),
};

export default article;

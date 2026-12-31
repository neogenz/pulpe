import type { Article } from "../guides";
import { ComparisonTable } from "../ComparisonTable";

const faq = [
  {
    question: "Pulpe et BudgetHub connectent-elles la banque ?",
    answer:
      "Non, ce n’est obligatoire ni d’un côté ni de l’autre. BudgetHub permet l’import CSV. Pulpe reste en saisie manuelle.",
  },
];

const article: Article = {
  faq,
  related: ["meilleure-app-budget-suisse", "alternative-ynab-suisse"],
  calculator: true,
  body: (
    <>
      <p>
        Choisis BudgetHub si tu veux importer tes extraits, scanner des
        justificatifs et poser des questions à un assistant. Choisis Pulpe si tu
        veux une app sur iPhone et Android, gratuite sans plafond, qui projette
        tes mois à venir. Les deux évitent la connexion bancaire forcée.
      </p>
      <p>
        BudgetHub le dit ainsi&nbsp;: «&nbsp;Datenhaltung in der Schweiz,
        Compute in der EU&nbsp;». C’est une PWA. Son offre gratuite compte cinq
        comptes, cinq scans de factures et dix crédits IA par mois, puis 6.90 ou
        11.90 CHF par mois.
      </p>

      <ComparisonTable
        caption="Pulpe comparée à BudgetHub"
        headers={["Critère", "Pulpe", "BudgetHub"]}
        rows={[
          [
            "Prix",
            "Gratuit, sans plafond",
            "Gratuit limité, puis 6.90 / 11.90 CHF/mois",
          ],
          ["Forme", "Web, iPhone et Android", "PWA"],
          ["Banque", "Saisie manuelle", "CSV, QR, pas de synchro forcée"],
          ["IA", "—", "BudgetAI (crédits selon l’offre)"],
          ["Angle", "Projection annuelle", "Suivi, import, analyses"],
          ["Foyer", "—", "Hubs pour couples et familles"],
          ["Langues", "FR, EN, DE, IT", "DE, FR, IT, EN"],
        ]}
      />

      <h2>Les points forts de BudgetHub</h2>
      <p>
        L’import CSV (presets pour plusieurs banques suisses), la lecture de
        QR-factures, BudgetAI, et les budgets à plusieurs. Si tu refuses de tout
        retaper, c’est l’outil. Pulpe n’a rien de tout ça aujourd’hui.
      </p>

      <h2>Les points forts de Pulpe</h2>
      <p>
        Une app sur iPhone et Android, aucun palier payant, et une vue des mois
        suivants&nbsp;: tu places une dépense en septembre, tu vois le
        disponible d’octobre. BudgetHub raconte surtout le passé et le mois en
        cours.
      </p>
      <p>
        Pulpe est plus jeune, sans import, sans foyer partagé. Si tu as déjà
        cinquante extraits à classer, BudgetHub te fera gagner du temps.
      </p>
    </>
  ),
};

export default article;

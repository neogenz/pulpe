import type { Metadata } from "next";
import Link from "next/link";
import { ArticleLayout } from "@/components/guides/ArticleLayout";
import { BudgetAppsComparison } from "@/components/guides/BudgetAppsComparison";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { NO_BANK_APPS } from "@/components/guides/budgetApps";
import { getGuide, guideMetadata } from "@/components/guides/guides";
import { getDictionary } from "@/content/dictionary";
import { DEFAULT_LOCALE } from "@/lib/i18n";

const guide = getGuide("app-budget-sans-connexion-bancaire");

export const generateMetadata = (): Promise<Metadata> => guideMetadata(guide);

const faq = [
  {
    question:
      "Quelle app de budget fonctionne sans connexion bancaire en Suisse ?",
    answer:
      "Pulpe, BudgetCH, MoneyControl, Finudy et Goodbudget fonctionnent en saisie manuelle. BudgetHub importe des fichiers (CSV, camt.053, PDF) sans se connecter à ta banque. Pulpe et BudgetCH sont gratuites, sans abonnement.",
  },
  {
    question: "Un budget sans connexion bancaire est-il moins précis ?",
    answer:
      "Pas pour planifier. Ce qui compte, ce sont les montants qui reviennent (loyer, primes, impôts) et les grosses dépenses : tu les connais avant ta banque. Une synchro t’aide surtout à revoir les petites dépenses passées.",
  },
  {
    question: "Combien de temps prend la saisie à la main ?",
    answer:
      "Le premier mois, une demi-heure pour poser les revenus et les charges fixes. Ensuite, quelques minutes par semaine pour noter les dépenses qui sortent de l’ordinaire.",
  },
  {
    question: "Pulpe peut-il importer mes relevés bancaires ?",
    answer:
      "Non. Pulpe ne se connecte à aucune banque et n’importe pas de relevés. Si tu veux importer un CSV ou un fichier camt.053, BudgetHub le fait.",
  },
];

export default async function NoBankAppPage() {
  return (
    <ArticleLayout
      guide={guide}
      faq={faq}
      dict={await getDictionary(DEFAULT_LOCALE)}
      cta={{
        lead: "Envie de planifier ton année sans donner accès à ta banque ?",
        button: "Créer mon budget gratuitement",
      }}
    >
      <p>
        <strong>En bref&nbsp;:</strong> oui, tu peux tenir ton budget en Suisse
        sans connecter ta banque. Pulpe, BudgetCH, MoneyControl, Finudy et
        Goodbudget fonctionnent en saisie manuelle, BudgetHub par import de
        fichiers. Pulpe et BudgetCH sont gratuites et sans abonnement.
      </p>
      <p>
        Cette page compare les six apps qui ne demandent pas tes accès
        bancaires, avec leurs prix vérifiés le 6 décembre 2026, puis montre
        comment tenir un budget à la main sans y passer tes soirées.
      </p>

      <h2>Pourquoi se passer de connexion bancaire</h2>
      <ul>
        <li>
          <strong>Tes comptes restent fermés. </strong>Aucune app ne lit tes
          mouvements ni ne garde un accès à ta banque.
        </li>
        <li>
          <strong>Ta banque n’a pas besoin d’être couverte. </strong>En Suisse,
          la synchronisation dépend de chaque établissement&nbsp;: une app peut
          couvrir UBS ou PostFinance et pas ta banque cantonale.
        </li>
        <li>
          <strong>Tu regardes devant, pas derrière. </strong>Une synchro te
          montre ce qui est déjà parti. Pour savoir ce qui restera en mars, il
          faut de toute façon poser toi-même impôts, primes et vacances.
        </li>
      </ul>

      <h2>Les six apps sans connexion bancaire</h2>
      <BudgetAppsComparison
        locale="fr"
        apps={NO_BANK_APPS}
        caption="Apps de budget utilisables en Suisse sans connexion bancaire"
      />

      <h2>Tenir son budget à la main en dix minutes par semaine</h2>
      <p>
        Prenons un salaire net de 6’000 CHF, un loyer de 1’800 CHF et une prime
        maladie de 420 CHF. Voici la routine qui suffit&nbsp;:
      </p>
      <ol>
        <li>
          <strong>Pose ton mois habituel une fois. </strong>Revenus, loyer,
          primes, abonnements, épargne prévue. Ces montants se répètent seuls
          chaque mois.
        </li>
        <li>
          <strong>Place les dépenses irrégulières dans leur mois. </strong>
          Acompte d’impôts, redevance Serafe, vacances d’été, cadeaux de
          décembre&nbsp;: chacune tombe dans le mois où elle sera payée.
        </li>
        <li>
          <strong>Note ce qui sort de l’ordinaire. </strong>Un garagiste, un
          billet de train, une sortie&nbsp;: pas chaque café, seulement ce qui
          change ton mois.
        </li>
        <li>
          <strong>Regarde le disponible une fois par semaine. </strong>Si le
          chiffre de mars passe sous zéro, tu le sais en janvier, pas en mars.
        </li>
      </ol>
      <p>
        Dans Pulpe, c’est exactement le déroulé&nbsp;: tu poses le mois type, tu
        places les dépenses irrégulières, et l’app recalcule ce qu’il te restera
        chaque mois de l’année.
      </p>

      <h2>Quand une synchro bancaire vaut la peine</h2>
      <p>
        Si tu veux surtout comprendre où part ton argent au quotidien, et que ta
        banque est couverte, une synchro te fera gagner du temps. Finch
        synchronise plusieurs banques suisses, avec deux connexions gratuites.
        Le{" "}
        <Link href="/conseils-budget/meilleure-app-budget-suisse">
          comparatif des dix apps
        </Link>{" "}
        détaille ces options.
      </p>

      <RelatedGuides
        slugs={[
          "meilleure-app-budget-suisse",
          "comment-faire-son-budget-en-suisse",
          "pulpe-vs-budgethub",
        ]}
        calculator
      />
    </ArticleLayout>
  );
}

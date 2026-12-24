import type { GuideLocale } from "./chrome";
import type { Article, GuideSlug } from "./guides";
import frAlternativeYnabSuisse from "./fr/alternative-ynab-suisse";
import frAppBudgetSansConnexionBancaire from "./fr/app-budget-sans-connexion-bancaire";
import frBudgetMensuelSuisseExemple from "./fr/budget-mensuel-suisse-exemple";
import frBudgeterPrimesMaladie from "./fr/budgeter-primes-maladie";
import frCommentFaireSonBudgetEnSuisse from "./fr/comment-faire-son-budget-en-suisse";
import frEpargnerAvecSalaireSuisse from "./fr/epargner-avec-salaire-suisse";
import frMeilleureAppBudgetSuisse from "./fr/meilleure-app-budget-suisse";
import frModeleBudgetExcelSuisse from "./fr/modele-budget-excel-suisse";
import frPulpeVsBudgetch from "./fr/pulpe-vs-budgetch";
import frPulpeVsBudgethub from "./fr/pulpe-vs-budgethub";
import deBesteBudgetAppSchweiz from "./de/beste-budget-app-schweiz";
import deBudgetAppOhneBankverbindung from "./de/budget-app-ohne-bankverbindung";
import deBudgetErstellenSchweiz from "./de/budget-erstellen-schweiz";
import deBudgetVorlageExcelSchweiz from "./de/budget-vorlage-excel-schweiz";
import deKrankenkassenpraemienBudgetieren from "./de/krankenkassenpraemien-budgetieren";
import itMiglioreAppBudgetSvizzera from "./it/migliore-app-budget-svizzera";
import itModelloBudgetExcelSvizzera from "./it/modello-budget-excel-svizzera";

// Imported by the routes only: `guides.ts` also feeds the proxy bundle.
export const ARTICLES: {
  [Locale in GuideLocale]: Record<GuideSlug<Locale>, Article>;
} = {
  fr: {
    "alternative-ynab-suisse": frAlternativeYnabSuisse,
    "app-budget-sans-connexion-bancaire": frAppBudgetSansConnexionBancaire,
    "budget-mensuel-suisse-exemple": frBudgetMensuelSuisseExemple,
    "budgeter-primes-maladie": frBudgeterPrimesMaladie,
    "comment-faire-son-budget-en-suisse": frCommentFaireSonBudgetEnSuisse,
    "epargner-avec-salaire-suisse": frEpargnerAvecSalaireSuisse,
    "meilleure-app-budget-suisse": frMeilleureAppBudgetSuisse,
    "modele-budget-excel-suisse": frModeleBudgetExcelSuisse,
    "pulpe-vs-budgetch": frPulpeVsBudgetch,
    "pulpe-vs-budgethub": frPulpeVsBudgethub,
  },
  de: {
    "beste-budget-app-schweiz": deBesteBudgetAppSchweiz,
    "budget-app-ohne-bankverbindung": deBudgetAppOhneBankverbindung,
    "budget-erstellen-schweiz": deBudgetErstellenSchweiz,
    "budget-vorlage-excel-schweiz": deBudgetVorlageExcelSchweiz,
    "krankenkassenpraemien-budgetieren": deKrankenkassenpraemienBudgetieren,
  },
  it: {
    "migliore-app-budget-svizzera": itMiglioreAppBudgetSvizzera,
    "modello-budget-excel-svizzera": itModelloBudgetExcelSvizzera,
  },
};

import type { Metadata } from "next";
import { ArticleLayout } from "@/components/guides/ArticleLayout";
import { BudgetAppsComparison } from "@/components/guides/BudgetAppsComparison";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { getGuide, guideMetadata } from "@/components/guides/guides";
import { getDictionary } from "@/content/dictionary";
import { DEFAULT_LOCALE } from "@/lib/i18n";

const guide = getGuide("meilleure-app-budget-suisse");

export const generateMetadata = (): Promise<Metadata> => guideMetadata(guide);

const faq = [
  {
    question: "Quelle est la meilleure app de budget en Suisse ?",
    answer:
      "Il n’y en a pas une pour tout le monde. Pour planifier l’année sans connecter ta banque, Pulpe. Pour tenir le budget du ménage avec l’outil des conseils en budget suisses, BudgetCH. Pour importer tes relevés et tes QR-factures, BudgetHub. Pour synchroniser tes comptes UBS ou PostFinance, Finch.",
  },
  {
    question: "Existe-t-il une app de budget gratuite en Suisse ?",
    answer:
      "Oui. Pulpe, BudgetCH et Finudy sont gratuites, sans abonnement. BudgetHub, Finch, MoneyControl et Wallet ont une version gratuite limitée, puis une offre payante.",
  },
  {
    question: "Quelle app de budget fonctionne sans connexion bancaire ?",
    answer:
      "Pulpe, BudgetCH, MoneyControl, Finudy et Goodbudget fonctionnent sans connecter de banque. BudgetHub importe des fichiers (CSV, camt.053, PDF) sans synchronisation. Finch et Wallet proposent une synchronisation bancaire.",
  },
  {
    question: "Quelle app de budget est open source ?",
    answer:
      "Pulpe est open source (licence AGPL-3.0) et s’utilise directement sur le web ou sur iPhone. Actual Budget est open source sous licence MIT, mais il faut l’installer soi-même.",
  },
  {
    question: "Comment ce comparatif a-t-il été fait ?",
    answer:
      "Chaque prix et chaque fonction ont été relus sur le site ou la fiche App Store de l’app le 6 décembre 2026. Ce qui n’y est pas écrit est marqué « non vérifié ». Aucune app n’a payé pour figurer ici. J’ai créé Pulpe, qui fait partie du tableau.",
  },
];

export default async function MeilleureAppPage() {
  return (
    <ArticleLayout
      guide={guide}
      faq={faq}
      dict={await getDictionary(DEFAULT_LOCALE)}
    >
      <p>
        <strong>En bref&nbsp;:</strong> en Suisse, la meilleure app de budget
        dépend de ce que tu veux faire. Pour planifier l’année sans banque,
        Pulpe. Pour le budget du ménage, BudgetCH. Pour importer tes relevés,
        BudgetHub. Pour synchroniser tes comptes, Finch. Les trois premières
        existent en français et comptent en francs.
      </p>
      <p>
        Ce comparatif 2027 met dix apps face aux mêmes critères&nbsp;: le prix
        réel, les langues, le franc suisse et la connexion bancaire. Pour
        chacune, tu trouveras pour qui elle est faite et sa limite principale, y
        compris pour Pulpe. Je suis le créateur de Pulpe&nbsp;: c’est pour ça
        que chaque chiffre ci-dessous renvoie au site de l’app concernée.
      </p>

      <h2>Les dix apps comparées</h2>
      <p>
        Les prix viennent des pages officielles ou de la fiche App Store suisse,
        relues le 6 décembre 2026. Quand un site ne dit rien sur un point, la
        case indique «&nbsp;non vérifié&nbsp;» plutôt qu’une supposition.
      </p>
      <BudgetAppsComparison locale="fr" />

      <h2>Avec ou sans connexion bancaire&nbsp;?</h2>
      <p>
        Une synchronisation bancaire t’épargne la saisie, mais elle donne à une
        app l’accès à tes comptes et ne regarde que le passé. Sans connexion, tu
        notes toi-même ce qui compte&nbsp;: c’est plus lent au début, et c’est
        souvent ce qui te fait vraiment regarder tes dépenses.
      </p>
      <p>
        En Suisse, la synchronisation n’est pas aussi répandue qu’en France ou
        aux États-Unis. Finch couvre UBS, PostFinance, Revolut ou Wise, mais
        indique une saisie manuelle pour Raiffeisen. YNAB n’annonce pas d’import
        direct pour les banques suisses. Si ta banque n’est pas couverte, une
        app pensée pour la saisie à la main t’évitera une déception.
      </p>

      <h2>Suivre le mois ou planifier l’année&nbsp;?</h2>
      <p>
        La plupart des apps te montrent ce que tu as déjà dépensé ce mois-ci.
        C’est utile, mais en Suisse les gros montants tombent rarement chaque
        mois&nbsp;: impôts, primes maladie qui augmentent en janvier, redevance
        Serafe, vacances d’été, 3e pilier en fin d’année.
      </p>
      <p>
        Si ces mois-là te prennent par surprise, regarde une app qui projette
        l’année. Dans Pulpe, tu poses un mois habituel, tu places ces dépenses
        dans les bons mois, et tu vois tout de suite combien il te restera en
        mars ou en décembre. Si tu veux surtout comprendre où est parti ton
        argent, BudgetHub, Finch ou Wallet t’aideront davantage.
      </p>

      <h2>Ce que Pulpe ne fait pas</h2>
      <p>
        Pulpe ne se connecte à aucune banque, n’importe pas tes relevés et ne
        gère pas encore de budget partagé dans un couple. L’app iPhone et l’app
        web sont disponibles, l’app Android est en test. C’est un projet que je
        mène seul&nbsp;: il est gratuit, sans publicité et sans abonnement, et
        son code source est public. Si tu as besoin d’import ou de synchro,
        prends l’outil qui le fait&nbsp;: le tableau ci-dessus est là pour ça.
      </p>

      <RelatedGuides
        slugs={[
          "pulpe-vs-budgethub",
          "pulpe-vs-budgetch",
          "alternative-ynab-suisse",
        ]}
        calculator
      />
    </ArticleLayout>
  );
}

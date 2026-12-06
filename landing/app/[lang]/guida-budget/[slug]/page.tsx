import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticleLayout } from "@/components/guides/ArticleLayout";
import { BudgetAppsComparison } from "@/components/guides/BudgetAppsComparison";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { TemplateArticle } from "@/components/guides/TemplateArticle";
import { IT_GUIDE_CHROME } from "@/components/guides/chrome";
import { guideMetadata } from "@/components/guides/guides";
import {
  IT_COMPARISON_SLUG,
  IT_GUIDES,
  IT_TEMPLATE_SLUG,
  getItGuide,
} from "@/components/guides/guides.it";
import { getDictionary } from "@/content/dictionary";
import { IT_ADVICE_SECTION_PATH } from "@/lib/routes";

type GuidePageParams = { params: Promise<{ lang: string; slug: string }> };

// Static export refuses an empty list, so this page emits `[lang]` and
// `[slug]` itself, for Italian only.
export function generateStaticParams() {
  return IT_GUIDES.map((guide) => ({ lang: "it", slug: guide.slug }));
}

function resolveItGuide(lang: string, slug: string) {
  if (lang !== "it") notFound();
  if (!IT_GUIDES.some((entry) => entry.slug === slug)) notFound();
  return getItGuide(slug);
}

export async function generateMetadata({
  params,
}: GuidePageParams): Promise<Metadata> {
  const { lang, slug } = await params;
  return guideMetadata(resolveItGuide(lang, slug), IT_GUIDE_CHROME);
}

const comparisonFaq = [
  {
    question: "Qual è la migliore app di budget in Svizzera?",
    answer:
      "Non ce n’è una per tutti. Per pianificare l’anno senza banca: Pulpe. Per il budget di casa con lo strumento delle consulenze budget svizzere: BudgetCH. Per importare estratti e QR-fatture: BudgetHub. Per sincronizzare i conti UBS o PostFinance: Finch.",
  },
  {
    question: "Esiste un’app di budget gratuita in Svizzera?",
    answer:
      "Sì. Pulpe, BudgetCH e Finudy sono gratuite e senza abbonamento. BudgetHub, Finch, MoneyControl e Wallet hanno una versione gratuita limitata e un’offerta a pagamento.",
  },
  {
    question: "Quale app di budget funziona senza collegamento bancario?",
    answer:
      "Pulpe, BudgetCH, MoneyControl, Finudy e Goodbudget funzionano senza collegare la banca. BudgetHub importa file (CSV, camt.053, PDF) senza sincronizzazione. Finch e Wallet offrono la sincronizzazione bancaria.",
  },
  {
    question: "Quale app di budget è open source?",
    answer:
      "Pulpe è open source (licenza AGPL-3.0) e si usa direttamente sul web o su iPhone. Actual Budget è open source con licenza MIT, ma bisogna installarla da soli.",
  },
  {
    question: "Come è stato fatto questo confronto?",
    answer:
      "Ogni prezzo e ogni funzione sono stati riletti sul sito o sulla scheda App Store dell’app il 6 dicembre 2026. Ciò che non vi è scritto è indicato come «non verificato». Nessuna app ha pagato per essere qui. Ho creato Pulpe, che fa parte della tabella.",
  },
];

const templateFaq = [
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

function ItRelatedGuides({ slugs }: { slugs: readonly string[] }) {
  return (
    <RelatedGuides
      slugs={slugs}
      resolve={getItGuide}
      sectionPath={IT_ADVICE_SECTION_PATH}
      locale="it"
      heading={IT_GUIDE_CHROME.relatedHeading}
    />
  );
}

function ComparisonArticle() {
  return (
    <>
      <p>
        <strong>In breve:</strong> in Svizzera la migliore app di budget dipende
        da cosa vuoi fare. Pianificare l’anno senza banca: Pulpe. Tenere il
        budget di casa: BudgetCH. Importare gli estratti: BudgetHub.
        Sincronizzare i conti: Finch. Le prime tre esistono in italiano e tutte
        contano in franchi.
      </p>
      <p>
        Questo confronto 2027 mette dieci app davanti agli stessi criteri:
        prezzo reale, lingue, franco svizzero e collegamento bancario. Per
        ognuna trovi per chi è fatta e il suo limite principale, anche per
        Pulpe. Sono il creatore di Pulpe: per questo ogni cifra qui sotto
        rimanda al sito dell’app.
      </p>

      <h2>Le dieci app a confronto</h2>
      <p>
        I prezzi vengono dalle pagine ufficiali o dalla scheda dell’App Store
        svizzero, rilette il 6 dicembre 2026. Quando un sito non dice nulla su
        un punto, la casella indica «non verificato» invece di un’ipotesi.
      </p>
      <BudgetAppsComparison locale="it" />

      <h2>Con o senza collegamento bancario?</h2>
      <p>
        La sincronizzazione bancaria ti risparmia l’inserimento, ma dà all’app
        l’accesso ai tuoi conti e mostra solo il passato. Senza collegamento
        annoti tu ciò che conta: all’inizio è più lento, ed è spesso ciò che ti
        fa guardare davvero le tue spese.
      </p>
      <p>
        In Svizzera la sincronizzazione è meno diffusa che in Italia o negli
        Stati Uniti. Finch copre UBS, PostFinance, Revolut e Wise, ma per
        Raiffeisen indica l’inserimento manuale. YNAB non annuncia
        l’importazione diretta per le banche svizzere. Se la tua banca non è
        coperta, un’app pensata per l’inserimento manuale ti eviterà una
        delusione.
      </p>

      <h2>Seguire il mese o pianificare l’anno?</h2>
      <p>
        La maggior parte delle app ti mostra quanto hai già speso questo mese.
        In Svizzera però le spese grosse arrivano di rado ogni mese: imposte,
        premi della cassa malati che aumentano a gennaio, il canone Serafe, le
        vacanze estive, il pilastro 3a a fine anno.
      </p>
      <p>
        Se quei mesi ti colgono di sorpresa, scegli un’app che proietta l’anno.
        In Pulpe imposti un mese tipo, metti queste spese nei mesi giusti e vedi
        subito quanto ti resterà a marzo o a dicembre. Se vuoi soprattutto
        capire dove sono finiti i tuoi soldi, BudgetHub, Finch o Wallet ti
        aiuteranno di più.
      </p>

      <h2>Cosa non fa Pulpe</h2>
      <p>
        Pulpe non si collega a nessuna banca, non importa estratti e non
        gestisce ancora un budget condiviso di coppia. L’app iPhone e l’app web
        sono disponibili, l’app Android è in test. Porto avanti il progetto da
        solo: è gratuito, senza pubblicità né abbonamento, e il codice sorgente
        è pubblico. Se ti servono importazione o sincronizzazione, scegli lo
        strumento che le offre: la tabella serve a questo.
      </p>

      <ItRelatedGuides slugs={[IT_TEMPLATE_SLUG]} />
    </>
  );
}

function articleFor(slug: string) {
  if (slug === IT_TEMPLATE_SLUG) {
    return {
      faq: templateFaq,
      body: (
        <>
          <TemplateArticle locale="it" />
          <ItRelatedGuides slugs={[IT_COMPARISON_SLUG]} />
        </>
      ),
    };
  }
  if (slug === IT_COMPARISON_SLUG) {
    return { faq: comparisonFaq, body: <ComparisonArticle /> };
  }
  return null;
}

export default async function ItBudgetGuidePage({ params }: GuidePageParams) {
  const { lang, slug } = await params;
  const guide = resolveItGuide(lang, slug);
  const article = articleFor(guide.slug);
  if (!article) notFound();

  return (
    <ArticleLayout
      guide={guide}
      faq={article.faq}
      dict={await getDictionary("it")}
      chrome={IT_GUIDE_CHROME}
    >
      {article.body}
    </ArticleLayout>
  );
}

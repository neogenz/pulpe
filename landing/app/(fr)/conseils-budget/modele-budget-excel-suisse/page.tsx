import type { Metadata } from "next";
import { ArticleLayout } from "@/components/guides/ArticleLayout";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { TemplateArticle } from "@/components/guides/TemplateArticle";
import { getGuide, guideMetadata } from "@/components/guides/guides";
import { getDictionary } from "@/content/dictionary";
import { DEFAULT_LOCALE } from "@/lib/i18n";

const guide = getGuide("modele-budget-excel-suisse");

export const generateMetadata = (): Promise<Metadata> => guideMetadata(guide);

const faq = [
  {
    question: "Le modèle de budget Excel est-il vraiment gratuit ?",
    answer:
      "Oui. Tu le télécharges sans compte ni adresse e-mail, et tu peux le modifier comme tu veux.",
  },
  {
    question: "Fonctionne-t-il sans Excel ?",
    answer:
      "Oui. Il s’ouvre dans Google Sheets (Fichier, puis Importer), dans Numbers sur Mac et iPhone, et dans LibreOffice. Les formules restent actives.",
  },
  {
    question: "Pourquoi un budget sur douze mois plutôt qu’un budget mensuel ?",
    answer:
      "Parce qu’en Suisse plusieurs grosses dépenses ne tombent qu’une ou quelques fois par an : impôts, franchise maladie, Serafe, vacances. Sur douze colonnes, tu vois quel mois sera serré avant d’y arriver.",
  },
  {
    question: "Le modèle contient-il des montants suisses de référence ?",
    answer:
      "Non. Il ne contient que les catégories et les formules. Tu y mets tes propres montants, ce qui évite des chiffres qui ne te ressemblent pas ou qui vieillissent.",
  },
];

export default async function ExcelTemplatePage() {
  return (
    <ArticleLayout
      guide={guide}
      faq={faq}
      dict={await getDictionary(DEFAULT_LOCALE)}
      cta={{
        lead: "Envie du même budget, recalculé tout seul ?",
        button: "Essayer Pulpe gratuitement",
      }}
    >
      <TemplateArticle locale="fr" />
      <RelatedGuides
        slugs={[
          "comment-faire-son-budget-en-suisse",
          "budget-mensuel-suisse-exemple",
          "budgeter-primes-maladie",
        ]}
        calculator
      />
    </ArticleLayout>
  );
}

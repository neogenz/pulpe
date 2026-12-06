import type { Metadata } from "next";
import {
  GuideIndex,
  guideIndexMetadata,
  type GuideIndexCopy,
} from "@/components/guides/GuideIndex";
import { CALCULATOR_ROUTE } from "@/lib/routes";

const copy: GuideIndexCopy = {
  title: "Conseils budget",
  description:
    "Des conseils concrets pour gérer ton budget en Suisse : méthode, chiffres et exemples pour savoir combien il te restera chaque mois.",
  intro:
    "Des méthodes concrètes pour gérer ton budget en Suisse et savoir combien il te restera chaque mois.",
  tool: {
    href: CALCULATOR_ROUTE,
    eyebrow: "Outil",
    title: "Calculateur de budget",
    text: "Calcule ton disponible en deux minutes, sans créer de compte. Les montants restent sur ta machine.",
  },
};

export const generateMetadata = (): Promise<Metadata> =>
  guideIndexMetadata("fr", copy);

export default function GuidesPage() {
  return <GuideIndex locale="fr" copy={copy} />;
}

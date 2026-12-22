import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  GuideIndex,
  guideIndexMetadata,
  type GuideIndexCopy,
} from "@/components/guides/GuideIndex";
import { DE_ADVICE_LABEL } from "@/lib/routes";

type Params = { params: Promise<{ lang: string }> };

const copy: GuideIndexCopy = {
  title: DE_ADVICE_LABEL,
  description:
    "Konkrete Anleitungen für dein Budget in der Schweiz: Methode, Zahlen, Vorlagen und Vergleiche, damit du weisst, was dir jeden Monat bleibt.",
  intro:
    "Anleitungen, Vorlagen und Vergleiche für dein Budget in der Schweiz, mit Beträgen in Franken.",
};

// Only the German root publishes this hub; /en and /it answer 404.
async function assertGerman({ params }: Params) {
  if ((await params).lang !== "de") notFound();
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  await assertGerman(props);
  return guideIndexMetadata("de", copy);
}

export default async function GermanGuidesPage(props: Params) {
  await assertGerman(props);
  return <GuideIndex locale="de" copy={copy} />;
}

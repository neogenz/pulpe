import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  GuideIndex,
  guideIndexMetadata,
  type GuideIndexCopy,
} from "@/components/guides/GuideIndex";
import { IT_ADVICE_LABEL } from "@/lib/routes";

type Params = { params: Promise<{ lang: string }> };

const copy: GuideIndexCopy = {
  title: IT_ADVICE_LABEL,
  description:
    "Guide pratiche per il tuo budget in Svizzera: metodo, cifre e confronti per sapere quanto ti resterà ogni mese.",
  intro:
    "Guide e confronti per gestire il tuo budget in Svizzera, con importi in franchi.",
};

// Only the Italian root publishes this hub; /en and /de answer 404.
async function assertItalian({ params }: Params) {
  if ((await params).lang !== "it") notFound();
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  await assertItalian(props);
  return guideIndexMetadata("it", copy);
}

export default async function ItalianGuidesPage(props: Params) {
  await assertItalian(props);
  return <GuideIndex locale="it" copy={copy} />;
}

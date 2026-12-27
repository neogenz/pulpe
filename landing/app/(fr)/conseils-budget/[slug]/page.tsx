import type { Metadata } from "next";
import { GuidePage, guidePageMetadata } from "@/components/guides/GuidePage";
import { GUIDES_BY_LOCALE } from "@/components/guides/guides";

type Params = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES_BY_LOCALE.fr.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return guidePageMetadata("fr", (await params).slug);
}

export default async function Page({ params }: Params) {
  return <GuidePage locale="fr" slug={(await params).slug} />;
}

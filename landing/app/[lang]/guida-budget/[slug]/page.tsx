import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuidePage, guidePageMetadata } from "@/components/guides/GuidePage";
import { IT_GUIDES } from "@/components/guides/guides.it";

type Params = { params: Promise<{ lang: string; slug: string }> };

// These pages exist in Italian only, so this route emits `[lang]` itself.
export function generateStaticParams() {
  return IT_GUIDES.map(({ slug }) => ({ lang: "it", slug }));
}

async function itSlug({ params }: Params) {
  const { lang, slug } = await params;
  if (lang !== "it") notFound();
  return slug;
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  return guidePageMetadata("it", await itSlug(props));
}

export default async function Page(props: Params) {
  return <GuidePage locale="it" slug={await itSlug(props)} />;
}

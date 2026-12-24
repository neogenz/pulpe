import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuidePage, guidePageMetadata } from "@/components/guides/GuidePage";
import { DE_GUIDES } from "@/components/guides/guides.de";

type Params = { params: Promise<{ lang: string; slug: string }> };

// These pages exist in German only, so this route emits `[lang]` itself.
export function generateStaticParams() {
  return DE_GUIDES.map(({ slug }) => ({ lang: "de", slug }));
}

async function deSlug({ params }: Params) {
  const { lang, slug } = await params;
  if (lang !== "de") notFound();
  return slug;
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  return guidePageMetadata("de", await deSlug(props));
}

export default async function Page(props: Params) {
  return <GuidePage locale="de" slug={await deSlug(props)} />;
}

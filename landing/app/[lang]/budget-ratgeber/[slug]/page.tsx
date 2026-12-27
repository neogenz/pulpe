import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuidePage, guidePageMetadata } from "@/components/guides/GuidePage";
import { GUIDES_BY_LOCALE } from "@/components/guides/guides";

type Params = { params: Promise<{ lang: string; slug: string }> };

// These pages exist in German only, so this route emits `[lang]` itself.
export function generateStaticParams() {
  return GUIDES_BY_LOCALE.de.map(({ slug }) => ({ lang: "de", slug }));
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

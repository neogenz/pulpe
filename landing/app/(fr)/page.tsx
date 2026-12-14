import { Home } from "@/components/pages/Home";
import { homeMetadata } from "@/components/pages/metadata";
import { getDictionary } from "@/content/dictionary";
import { DEFAULT_LOCALE } from "@/lib/i18n";

// The hero shows the picture of the current season, chosen at render time.
export const revalidate = 3600;

export const generateMetadata = () => homeMetadata(DEFAULT_LOCALE);

export default async function LandingPage() {
  return (
    <Home dict={await getDictionary(DEFAULT_LOCALE)} locale={DEFAULT_LOCALE} />
  );
}

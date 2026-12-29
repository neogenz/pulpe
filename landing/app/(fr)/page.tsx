import { Home } from "@/components/pages/Home";
import { homeMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

// The hero shows the picture of the current season, chosen at render time.
export const revalidate = 3600;

export const generateMetadata = () => homeMetadata(DEFAULT_LOCALE);

export default function LandingPage() {
  return <Home locale={DEFAULT_LOCALE} />;
}

import { Support } from "@/components/pages/Support";
import { supportMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

export const generateMetadata = () => supportMetadata(DEFAULT_LOCALE);

export default function SupportPage() {
  return <Support locale={DEFAULT_LOCALE} />;
}

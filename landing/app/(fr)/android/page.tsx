import { AndroidBeta } from "@/components/pages/AndroidBeta";
import { androidBetaMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

export const generateMetadata = () => androidBetaMetadata(DEFAULT_LOCALE);

export default function AndroidBetaPage() {
  return <AndroidBeta locale={DEFAULT_LOCALE} />;
}

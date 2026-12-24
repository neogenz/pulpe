import { SupportGuide } from "@/components/pages/SupportGuide";
import { supportGuideMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

export const generateMetadata = () => supportGuideMetadata(DEFAULT_LOCALE);

export default function ModelsAndBudgetsGuidePage() {
  return <SupportGuide locale={DEFAULT_LOCALE} />;
}

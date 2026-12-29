import { SupportAssistant } from "@/components/pages/SupportAssistant";
import { supportAssistantMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

export const generateMetadata = () => supportAssistantMetadata(DEFAULT_LOCALE);

export default function ConnectAssistantGuidePage() {
  return <SupportAssistant locale={DEFAULT_LOCALE} />;
}

import { Changelog } from "@/components/pages/Changelog";
import { changelogMetadata } from "@/components/pages/metadata";
import { DEFAULT_LOCALE } from "@/lib/i18n";

export const generateMetadata = () => changelogMetadata(DEFAULT_LOCALE);

export default function ChangelogPage() {
  return <Changelog locale={DEFAULT_LOCALE} />;
}

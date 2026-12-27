import { readFileSync } from "@/core/testing/source-files";
import { i18n, translate } from "./i18n";

describe("phase 10 template localization", () => {
  it.each(["fr", "en", "de", "it"])("fills the month count in %s", (locale) => {
    i18n.locale = locale;
    expect(
      translate("templates.lines.propagationBody", { count: 2 }),
    ).not.toContain("%{");
  });

  it("keeps destructive template dialogs locked while writing", () => {
    const detail = readFileSync(
      "src/app/(main)/(tabs)/(templates)/template/[id].tsx",
      "utf8",
    );
    expect(detail).toContain("dismissable={!removeLine.isPending}");
    expect(detail).toContain("dismissable={!removeTemplate.isPending}");
  });
});

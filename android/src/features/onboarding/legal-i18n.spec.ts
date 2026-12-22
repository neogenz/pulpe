import de from "@/core/i18n/catalogs/de.json";
import en from "@/core/i18n/catalogs/en.json";
import fr from "@/core/i18n/catalogs/fr.json";
import it_ from "@/core/i18n/catalogs/it.json";

describe("the legal sentence of the onboarding", () => {
  // « Ton compte » is created on one page or the other: same commitment on both.
  it.each([
    ["fr", fr, "tu acceptes"],
    ["en", en, "you accept"],
    ["de", de, "akzeptierst"],
    ["it", it_, "accetti"],
  ])("commits to the same terms on both pages in %s", (_, catalog, verb) => {
    const { welcome, registration } = catalog.onboarding;
    const commitment = (sentence: string) => sentence.split(verb)[1];

    expect(commitment(welcome.legal)).toBeTruthy();
    expect(commitment(registration.legal)).toBe(commitment(welcome.legal));
  });
});

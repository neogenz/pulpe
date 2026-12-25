import { readFileSync, sourceFiles } from "@/core/testing/source-files";

/**
 * The rules of the « feutre hybride » direction that a screen can break
 * without a type or a test noticing: a button drawn another way, a Paper
 * dialog where the boards draw a centred alert, a component that went with
 * the white hero card.
 */
describe("the direction's shared parts", () => {
  const files = sourceFiles("src").filter((path) => !path.includes(".spec."));
  const reading = (pattern: RegExp, allowed: string[] = []) =>
    files.filter(
      (path) =>
        !allowed.some((name) => path.endsWith(name)) &&
        pattern.test(readFileSync(path, "utf8")),
    );

  it("draws every button through ActionButton, bar the section's link", () => {
    expect(
      reading(/<Button[\s>]/, [
        "core/ui/action-button.tsx",
        "section-header.tsx",
      ]),
    ).toEqual([]);
  });

  it("asks a confirmation with ConfirmAlert, never a Paper dialog", () => {
    expect(reading(/<Dialog[\s>.]/)).toEqual([]);
  });

  it("keeps no white hero card", () => {
    expect(reading(/\bHeroZone\b|\bContentZone\b|\bHeroAppBar\b/)).toEqual([]);
  });

  it("names a currency in the language of the app, not the French of its metadata", () => {
    expect(reading(/CURRENCY_METADATA\[[^\]]+\]\.nativeName/)).toEqual([]);
  });

  it("never replaces the hitSlop Paper gives its icon buttons", () => {
    // Paper pads an icon button by 10 on each side; a hitSlop of ours replaces
    // that padding instead of adding to it, and shrinks the touch area.
    const overriding = files.filter((path) =>
      /<(Appbar\.Action|Appbar\.BackAction|IconButton)\b[^>]*\bhitSlop=/s.test(
        readFileSync(path, "utf8"),
      ),
    );
    expect(overriding).toEqual([]);
  });

  it("draws every Paper icon button in a 48 box", () => {
    // These three size theirs to 48 themselves.
    const sized = [
      "core/ui/sheet.tsx",
      "core/tips/tooltip.tsx",
      "core/ui/disc-control.tsx",
    ];
    const count = (source: string, pattern: RegExp) =>
      (source.match(pattern) ?? []).length;
    const short = files
      .filter((path) => !sized.some((name) => path.endsWith(name)))
      .filter((path) => {
        const source = readFileSync(path, "utf8");
        return (
          count(source, /<Appbar\.Action|<Appbar\.BackAction|<IconButton/g) >
          count(source, /\bTOUCH_BOX\b(?!,| })/g)
        );
      });
    expect(short).toEqual([]);
  });
});

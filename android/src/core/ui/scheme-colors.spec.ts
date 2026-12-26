import { readFileSync, sourceFiles } from "@/core/testing/source-files";

/**
 * `useColorScheme()` returns `null` when the system has not said, and twenty
 * screens each wrote their own `=== "dark" ? … : …` to decide what that meant.
 * They happened to agree; nothing made them. The hooks in `scheme-colors.ts`
 * are the single place that resolves it, so indexing a palette anywhere else is
 * a twenty-first opinion waiting to disagree.
 */
describe("the financial and hero palettes", () => {
  it("are only ever indexed by the scheme hooks", () => {
    const indexed = sourceFiles("src")
      .filter((path) => !path.endsWith("core/ui/scheme-colors.ts"))
      .filter((path) => {
        const source = readFileSync(path, "utf8");
        return (
          source.includes("FINANCIAL_COLORS[") ||
          source.includes("HERO_COLORS[") ||
          source.includes("SHEET_COLORS[") ||
          source.includes("V2_COLORS[")
        );
      });

    expect(indexed).toEqual([]);
  });

  it("colours a nature only in the onboarding preview, the one board that draws it", () => {
    const coloured = sourceFiles("src").filter((path) =>
      /financial\.(income|expense)\b/.test(readFileSync(path, "utf8")),
    );

    expect(coloured).toEqual([
      "src/features/onboarding/steps/budget-preview-step.tsx",
    ]);
  });
});

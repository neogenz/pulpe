import type { TextStyle } from "react-native";

import { contrast } from "@/core/testing/contrast";

import {
  BRAND_TYPE,
  DISPLAY_FAMILY,
  DISPLAY_LINE_FLOOR,
  elevationLadder,
  ENTRY_COLORS,
  FINANCIAL_COLORS,
  pulpeDarkTheme,
  pulpeLightTheme,
  V2_COLORS,
} from "./theme";

function brandTypeAt(fontScale: number): typeof BRAND_TYPE {
  let roles = BRAND_TYPE;
  jest.isolateModules(() => {
    const { PixelRatio } =
      jest.requireActual<typeof import("react-native")>("react-native");
    jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(fontScale);
    roles = jest.requireActual<typeof import("./theme")>("./theme").BRAND_TYPE;
  });
  return roles;
}

afterEach(() => jest.restoreAllMocks());

describe("elevationLadder", () => {
  it("leaves the unelevated level uncoloured", () => {
    expect(elevationLadder("#FFFFFF", "#006E25").level0).toBe("transparent");
  });

  it("tints the surface with the brand, a little more at each level", () => {
    const ladder = elevationLadder("#FFFFFF", "#006E25");

    expect(ladder.level1).toBe("#f2f8f4");
    expect(ladder.level3).toBe("#e3efe7");
    expect(ladder.level5).toBe("#dbebe0");
  });

  it("lightens instead when the surface is the dark one", () => {
    const ladder = elevationLadder("#1A1816", "#7EDB83");

    expect(ladder.level1).toBe("#1f221b");
    expect(ladder.level5).toBe("#283325");
  });
});

/**
 * The whole point of the ladder: nothing in either theme falls back to MD3's
 * baseline, whose elevated surfaces are tinted purple.
 */
describe("the themes", () => {
  it("carry an elevation ladder of their own", () => {
    expect(pulpeLightTheme.colors.elevation.level2).toBe("#ebf3ee");
    expect(pulpeDarkTheme.colors.elevation.level2).toBe("#22281f");
  });

  it("give dialogs the plain card surface, not a tint", () => {
    expect(pulpeLightTheme.colors.elevation.level3).toBe("#FFFFFF");
    expect(pulpeDarkTheme.colors.elevation.level3).toBe("#1A1816");
  });
});

/**
 * `useFonts` names a font after the key it is given, and a wrong name loads
 * without an error: the text silently falls back to Roboto. Nothing else in the
 * suite renders a real font, so this is the one place a wrong name shows.
 */
const { existsSync } = jest.requireActual<{
  existsSync(path: string): boolean;
}>("node:fs");

describe("Poppins", () => {
  it("names one family per weight, each the name of its font file", () => {
    expect(DISPLAY_FAMILY).toEqual({
      medium: "Poppins-Medium",
      semiBold: "Poppins-SemiBold",
      bold: "Poppins-Bold",
      extraBold: "Poppins-ExtraBold",
    });
    for (const family of Object.values(DISPLAY_FAMILY)) {
      expect(existsSync(`assets/fonts/${family}.ttf`)).toBe(true);
    }
  });

  it("draws every brand role and every display variant in one of them", () => {
    const families = Object.values(DISPLAY_FAMILY);
    for (const role of Object.values(BRAND_TYPE)) {
      expect(families).toContain(role.fontFamily);
    }
    for (const theme of [pulpeLightTheme, pulpeDarkTheme]) {
      expect(theme.fonts.displaySmall.fontFamily).toBe("Poppins-ExtraBold");
      expect(theme.fonts.headlineMedium.fontFamily).toBe("Poppins-ExtraBold");
      // Unnamed, or React Native draws a weight of 600 as regular.
      expect(theme.fonts.bodyLarge.fontFamily).toBeUndefined();
      expect(theme.fonts.labelLarge.fontFamily).toBeUndefined();
      expect(theme.fonts.default.fontFamily).toBeUndefined();
    }
  });
});

/** Drawn with digits only: no foot, no accent to hold. */
const FIGURE_ROLES = new Set([
  "monthFigure",
  "monthCents",
  "homeFigure",
  "homeCents",
  "balanceFigure",
  "tileFigure",
  "entryAmount",
  "entryCents",
  "paceFigure",
  "ringFigure",
]);

describe("the line of a Poppins role", () => {
  it("holds the foot of a « g » in every role that writes words", () => {
    const tooShort = Object.entries(brandTypeAt(1))
      .filter(([role]) => !FIGURE_ROLES.has(role))
      .filter(
        ([, { fontSize, lineHeight }]) =>
          (lineHeight ?? 0) / fontSize < DISPLAY_LINE_FLOOR,
      )
      .map(([role]) => role);

    expect(tooShort).toEqual([]);
  });

  // The dp Android 14 gives a sp size at its largest text setting.
  const enlarged = (sp: number) => {
    const sizes = [8, 10, 12, 14, 18, 20, 24, 30, 100];
    const drawn = [16, 20, 24, 26, 30, 34, 36, 38, 100];
    const next = sizes.findIndex((size) => size >= sp);
    const [from = 0, to = 0] = sizes.slice(next - 1, next + 1);
    const [low = 0, high = 0] = drawn.slice(next - 1, next + 1);
    return low + ((high - low) * (sp - from)) / (to - from);
  };

  it("still holds it at the largest system text, in every title", () => {
    const cut = Object.entries(brandTypeAt(2))
      .filter(([role]) => /Title$|Heading$|Question$|verdict/.test(role))
      .filter(
        ([, { fontSize, lineHeight }]) =>
          lineHeight !== undefined &&
          enlarged(lineHeight) / enlarged(fontSize) < DISPLAY_LINE_FLOOR,
      )
      .map(([role]) => role);

    expect(cut).toEqual([]);
  });

  it("pulls its letters no closer than the boards at the largest system text", () => {
    const boards: Record<string, TextStyle> = brandTypeAt(1);
    const closer = Object.entries<TextStyle>(brandTypeAt(2))
      .filter(
        ([role, { fontSize = 0, letterSpacing = 0 }]) =>
          // Under 8 sp the setting is a plain doubling.
          (letterSpacing * 2) / enlarged(fontSize) <
          (boards[role]?.letterSpacing ?? 0) / fontSize,
      )
      .map(([role]) => role);

    expect(closer).toEqual([]);
  });

  it("holds the comma and the apostrophe of a figure", () => {
    for (const role of FIGURE_ROLES) {
      const { fontSize, lineHeight } =
        BRAND_TYPE[role as keyof typeof BRAND_TYPE];
      expect((lineHeight ?? 0) / fontSize).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("the entry screens' tokens", () => {
  it("read white on the forest, whose two greens are deep enough", () => {
    expect(contrast(ENTRY_COLORS.ink, ENTRY_COLORS.top)).toBeGreaterThan(7);
    expect(contrast(ENTRY_COLORS.ink, ENTRY_COLORS.bottom)).toBeGreaterThan(7);
    expect(contrast(ENTRY_COLORS.link, ENTRY_COLORS.bottom)).toBeGreaterThan(
      4.5,
    );
  });
});

describe("the highlight band", () => {
  it.each([
    ["light", pulpeLightTheme],
    ["dark", pulpeDarkTheme],
  ] as const)(
    "keeps the figure readable on it in the %s theme",
    (scheme, theme) => {
      expect(
        contrast(theme.colors.onSurface, V2_COLORS[scheme].highlight),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe("the marks and inks of the boards against their grounds", () => {
  const themes = {
    light: pulpeLightTheme,
    dark: pulpeDarkTheme,
  } as const;

  it.each(["light", "dark"] as const)(
    "keep a hand-drawn tick legible on the paper and on a card in the %s theme",
    (scheme) => {
      const { background, surface } = themes[scheme].colors;
      expect(
        contrast(V2_COLORS[scheme].handMark, background),
      ).toBeGreaterThanOrEqual(7);
      expect(
        contrast(V2_COLORS[scheme].handMark, surface),
      ).toBeGreaterThanOrEqual(7);
    },
  );

  it.each(["light", "dark"] as const)(
    "keep the ring of a row to tick at the 3:1 floor of a control in the %s theme",
    (scheme) => {
      const { background, surface } = themes[scheme].colors;
      expect(
        contrast(V2_COLORS[scheme].pointRing, background),
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrast(V2_COLORS[scheme].pointRing, surface),
      ).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(["light", "dark"] as const)(
    "read the ochre of an overrun on the paper and on a card in the %s theme",
    (scheme) => {
      const { background, surface } = themes[scheme].colors;
      const { overBudget } = FINANCIAL_COLORS[scheme];
      expect(contrast(overBudget, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(overBudget, surface)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["light", "dark"] as const)(
    "read the ink of a secondary pill on its wash in the %s theme",
    (scheme) => {
      expect(
        contrast(V2_COLORS[scheme].accentInk, V2_COLORS[scheme].accentWash),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});

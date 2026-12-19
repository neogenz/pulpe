import {
  BRAND_TYPE,
  DISPLAY_FAMILY,
  elevationLadder,
  EMPHASIS,
  ENTRY_COLORS,
  FINANCIAL_COLORS,
  HERO_COLORS,
  PIN_PAD,
  pulpeDarkTheme,
  pulpeLightTheme,
  V2_COLORS,
} from "./theme";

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
      expect(theme.fonts.bodyLarge.fontFamily).not.toMatch(/Poppins/);
    }
  });

  it("paints the paper of the boards, light and dark", () => {
    expect(pulpeLightTheme.colors.background).toBe("#F7F6F3");
    expect(pulpeDarkTheme.colors.background).toBe("#121611");
  });
});

describe("the marks of the feutre boards", () => {
  it("draw the tick in forest ink, pale in the dark", () => {
    expect(V2_COLORS.light.handMark).toBe("#0E3A1C");
    expect(V2_COLORS.dark.handMark).toBe("#CFE8D6");
  });

  it("fill what remains of the month's gauge in green, deeper in the dark", () => {
    expect(V2_COLORS.light.gaugeRemaining).toBe("#AAEC96");
    expect(V2_COLORS.dark.gaugeRemaining).toBe("#3E8E52");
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

  it("keep the boards' code pad: a 78 key, 14 dots, and a 45% faded pill", () => {
    expect(PIN_PAD).toMatchObject({ key: 78, dot: 14, dotGap: 18 });
    expect(EMPHASIS.faded).toBe(0.45);
  });
});

/** WCAG relative luminance, enough to hold the band to the contrast floor. */
function contrast(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.03928
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

describe("the fills the boards draw behind a curve and under a chosen segment", () => {
  it("are the paper green and the dark card green of the boards", () => {
    expect(V2_COLORS.light.chartArea).toBe("#D6F4CD");
    expect(V2_COLORS.dark.chartArea).toBe("#1F3B27");
    expect(V2_COLORS.light.segmentOn).toBe("#FFFFFF");
    expect(V2_COLORS.dark.segmentOn).toBe("#4A4640");
  });
});

describe("the highlight band", () => {
  it("is the felt-tip green of the boards, deeper in the dark", () => {
    expect(V2_COLORS.light.highlight).toBe("#C2F3B5");
    expect(V2_COLORS.dark.highlight).toBe("#2E6B3C");
  });

  it.each(["light", "dark"] as const)(
    "keeps the figure readable on it in the %s theme",
    (scheme) => {
      expect(
        contrast(HERO_COLORS[scheme].ink, V2_COLORS[scheme].highlight),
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
    "read the ochre of an overrun on the paper in the %s theme",
    (scheme) => {
      expect(
        contrast(
          FINANCIAL_COLORS[scheme].overBudget,
          themes[scheme].colors.background,
        ),
      ).toBeGreaterThanOrEqual(4.5);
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

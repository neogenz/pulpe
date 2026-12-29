import {
  capitalizeFirst,
  elidedKey,
  formatDayHeading,
  formatDayMonth,
  formatDayMonthShort,
  formatDayNumber,
  formatInstantDay,
  formatInstantDayShort,
  formatIsoDate,
  formatMonthLabel,
  formatMonthName,
  formatMonthShort,
  formatMonthYearShort,
  formatNamedDayShort,
  formatRelativeDay,
} from "./date-format";

describe("localized day labels", () => {
  it.each([
    ["fr", "5 août", "aujourd'hui", "hier"],
    ["en", "August 5", "today", "yesterday"],
    ["de", "5. August", "heute", "gestern"],
    ["it", "5 agosto", "oggi", "ieri"],
  ])(
    "formats calendar and relative days in %s",
    (locale, day, today, yesterday) => {
      const now = new Date(2026, 7, 5, 12);
      expect(formatDayMonth(now, locale)).toBe(day);
      expect(formatRelativeDay(now, now, locale)).toBe(today);
      expect(formatRelativeDay(new Date(2026, 7, 4), now, locale)).toBe(
        yesterday,
      );
    },
  );

  it("does not require Intl.RelativeTimeFormat on Hermes", () => {
    const relativeTimeFormat = Intl.RelativeTimeFormat;
    Object.defineProperty(Intl, "RelativeTimeFormat", {
      configurable: true,
      value: undefined,
    });

    try {
      const now = new Date(2026, 7, 5, 12);
      expect(formatRelativeDay(now, now, "en")).toBe("today");
    } finally {
      Object.defineProperty(Intl, "RelativeTimeFormat", {
        configurable: true,
        value: relativeTimeFormat,
      });
    }
  });

  it("keeps the French first-day ordinal", () => {
    expect(formatDayMonth(new Date(2026, 7, 1), "fr")).toBe("1er août");
    expect(formatDayMonth(new Date(2026, 7, 1), "en")).toBe("August 1");
  });

  it("writes the Italian first day as an ordinal too, like iOS", () => {
    expect(formatDayMonth(new Date(2026, 7, 1), "it")).toBe("1º agosto");
    expect(formatDayMonth(new Date(2026, 7, 2), "it")).toBe("2 agosto");
    expect(formatDayMonth(new Date(2026, 7, 1), "de")).toBe("1. August");
  });

  it.each([
    ["fr", "30 nov. 2026"],
    ["en", "Nov 30, 2026"],
    ["de", "30. Nov. 2026"],
    ["it", "30 nov 2026"],
  ])("writes a full date the way %s does", (locale, date) => {
    expect(formatIsoDate("2026-11-30", locale)).toBe(date);
  });

  it("keeps the same ordinal on a full date", () => {
    expect(formatIsoDate("2027-05-01", "fr")).toBe("1er mai 2027");
    expect(formatIsoDate("2027-05-02", "fr")).toBe("2 mai 2027");
    expect(formatIsoDate("2027-05-01", "en")).toBe("May 1, 2027");
  });
});

describe("formatMonthYearShort", () => {
  it("abbreviates the long month names", () => {
    expect(formatMonthYearShort(1, 2026, "fr")).toBe("janv. 2026");
    expect(formatMonthYearShort(10, 2026, "fr")).toBe("oct. 2026");
    expect(formatMonthYearShort(12, 2026, "fr")).toBe("déc. 2026");
  });

  it("leaves whole the ones French does not abbreviate", () => {
    expect(formatMonthYearShort(3, 2026, "fr")).toBe("mars 2026");
    expect(formatMonthYearShort(5, 2026, "fr")).toBe("mai 2026");
    expect(formatMonthYearShort(8, 2026, "fr")).toBe("août 2026");
  });
});

describe("formatMonthLabel", () => {
  it.each([
    ["fr-CH", "Août 2026"],
    ["en-CH", "August 2026"],
    ["de-CH", "August 2026"],
    ["it-CH", "Agosto 2026"],
  ])("formats the month in %s", (locale, expected) => {
    expect(formatMonthLabel(8, 2026, locale)).toBe(expected);
  });
});

describe("elidedKey", () => {
  const keyOf = (month: number) =>
    elidedKey("create", formatMonthName(month, 2026, "fr"));

  it("elides before the three months that start with a vowel", () => {
    expect([4, 8, 10].map(keyOf)).toEqual([
      "createElided",
      "createElided",
      "createElided",
    ]);
  });

  it("keeps the article everywhere else", () => {
    expect([1, 11].map(keyOf)).toEqual(["create", "create"]);
  });

  // Labels that lead a sentence are capitalised, and the accent survives it.
  it("reads the first letter whatever its case", () => {
    expect(elidedKey("create", formatMonthLabel(8, 2026, "fr"))).toBe(
      "createElided",
    );
    expect(elidedKey("create", "État")).toBe("createElided");
    expect(elidedKey("create", formatMonthLabel(12, 2026, "fr"))).toBe(
      "create",
    );
  });
});

describe("formatInstantDay", () => {
  it("names the day the instant fell on here, not its UTC day", () => {
    // Half past midnight, local: the UTC day is the one before anywhere east
    // of Greenwich.
    const instant = new Date(2026, 9, 2, 0, 30).toISOString();

    expect(formatInstantDay(instant, "fr-CH")).toBe(
      formatIsoDate("2026-10-02", "fr-CH"),
    );
  });
});

describe("formatDayMonthShort", () => {
  it("abbreviates the month and keeps the ordinal of the first", () => {
    expect(formatDayMonthShort(new Date(2026, 9, 25), "fr")).toBe("25 oct.");
    expect(formatDayMonthShort(new Date(2026, 10, 1), "fr")).toBe("1er nov.");
    expect(formatDayMonthShort(new Date(2026, 9, 25), "en")).toBe("Oct 25");
  });

  it("puts the point after a German day and keeps the Italian ordinal", () => {
    expect(formatDayMonthShort(new Date(2026, 9, 25), "de")).toBe("25. Okt.");
    expect(formatDayMonthShort(new Date(2026, 10, 1), "it")).toBe("1º nov");
  });
});

describe("day headings", () => {
  const now = new Date(2026, 10, 3, 12);

  it.each([
    ["fr", new Date(2026, 10, 3), "Aujourd'hui · 3 nov."],
    ["fr", new Date(2026, 10, 2), "Hier · 2 nov."],
    ["fr", new Date(2026, 10, 1), "Dimanche 1er nov."],
    ["fr", new Date(2026, 9, 31), "Samedi 31 oct."],
    ["en", new Date(2026, 10, 3), "Today · Nov 3"],
  ])("writes %s %s as %s", (locale, date, expected) => {
    expect(formatDayHeading(date, now, locale)).toBe(expected);
  });

  it("capitalises the first letter in the locale", () => {
    expect(capitalizeFirst("hier", "fr")).toBe("Hier");
  });

  it("reads an older relative day as a short date on request", () => {
    expect(formatRelativeDay(new Date(2026, 9, 25), now, "fr", "short")).toBe(
      "25 oct.",
    );
    expect(formatRelativeDay(new Date(2026, 9, 25), now, "fr")).toBe(
      "25 octobre",
    );
  });
});

describe("formatMonthShort", () => {
  it.each([
    ["fr", 1, "janv."],
    ["fr", 3, "mars"],
    ["en", 9, "Sep"],
  ])("names month %s-%s in a few letters", (locale, month, expected) => {
    expect(formatMonthShort(month, 2026, locale)).toBe(expected);
  });
});

describe("formatNamedDayShort", () => {
  const now = new Date(2026, 10, 3, 12);

  it("names today and yesterday in front of the short date", () => {
    expect(formatNamedDayShort(now, now, "fr")).toBe("Aujourd'hui, 3 nov.");
    expect(formatNamedDayShort(new Date(2026, 10, 2), now, "fr")).toBe(
      "Hier, 2 nov.",
    );
    expect(formatNamedDayShort(now, now, "en")).toBe("Today, Nov 3");
  });

  it("gives any other day as the short date alone", () => {
    expect(formatNamedDayShort(new Date(2026, 9, 20), now, "fr")).toBe(
      "20 oct.",
    );
  });
});

describe("formatDayNumber", () => {
  it("writes the first as an ordinal where the language does", () => {
    expect(formatDayNumber(1, "fr")).toBe("1er");
    expect(formatDayNumber(1, "it-CH")).toBe("1º");
    expect(formatDayNumber(1, "de")).toBe("1");
    expect(formatDayNumber(25, "fr")).toBe("25");
  });
});

describe("formatInstantDayShort", () => {
  const now = new Date(2026, 11, 22);

  it("drops the year while it is the current one, and keeps another", () => {
    expect(formatInstantDayShort("2026-10-12T10:00:00.000Z", now, "fr")).toBe(
      "12 oct.",
    );
    expect(formatInstantDayShort("2025-10-12T10:00:00.000Z", now, "fr")).toBe(
      "12 oct. 2025",
    );
  });
});

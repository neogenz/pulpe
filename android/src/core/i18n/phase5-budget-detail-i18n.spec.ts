import { i18n, translate, translateForLocale } from "./i18n";

describe("phase 5 budget detail localization", () => {
  it.each([
    ["fr", "Disponible à dépenser", "Dépassées"],
    ["en", "Available to spend", "Over plan"],
    ["de", "Verfügbar zum Ausgeben", "Überschritten"],
    ["it", "Disponibile da spendere", "Superate"],
  ])(
    "resolves reading states from the live %s catalog",
    (locale, hero, status) => {
      i18n.locale = locale;
      expect(translate("budgets.detail.hero.available")).toBe(hero);
      expect(translate("budgets.detail.filters.over")).toBe(status);
    },
  );
});

describe("phase 3 month screen localization", () => {
  it.each([
    ["fr", "Disponible prévu", "À combler", "Chaque mois", "Une fois"],
    ["en", "Planned available", "To cover", "Every month", "Once"],
    ["de", "Geplant verfügbar", "Zu decken", "Jeden Monat", "Einmalig"],
    ["it", "Disponibile previsto", "Da coprire", "Ogni mese", "Una volta"],
  ])(
    "pins the %s words of the boards",
    (locale, projected, short, fixed, oneOff) => {
      i18n.locale = locale;
      expect(translate("budgets.detail.hero.availableProjected")).toBe(
        projected,
      );
      expect(translate("budgets.detail.hero.short")).toBe(short);
      expect(translate("vocabulary.recurrence.fixed")).toBe(fixed);
      expect(translate("vocabulary.recurrence.one_off")).toBe(oneOff);
    },
  );

  it.each([
    ["fr", "pour 21 jours", "dans 22 jours"],
    ["en", "for 21 days", "in 22 days"],
    ["de", "für 21 Tage", "in 22 Tagen"],
    ["it", "per 21 giorni", "tra 22 giorni"],
  ])(
    "writes the %s hand note with its plural",
    (locale, remaining, upcoming) => {
      i18n.locale = locale;
      expect(translate("budgets.detail.note.remaining", { count: 21 })).toBe(
        remaining,
      );
      expect(translate("budgets.detail.note.upcoming", { count: 22 })).toBe(
        upcoming,
      );
    },
  );

  it("elides the French month in the carry-over title and in nothing else", () => {
    i18n.locale = "fr";
    expect(
      translate("budgets.detail.rollover.titleElided", { month: "octobre" }),
    ).toBe("Report d'octobre");
    expect(
      translate("budgets.detail.rollover.title", { month: "novembre" }),
    ).toBe("Report de novembre");
  });

  it("keeps the other languages free of French words", () => {
    for (const locale of ["en", "de", "it"]) {
      i18n.locale = locale;
      for (const key of [
        "budgets.detail.menu.goToMonth",
        "budgets.detail.menu.compareAccounts",
        "budgets.detail.menu.show",
        "budgets.detail.menu.showAll",
        "budgets.detail.rollover.subtitle",
        "budgets.detail.rollover.estimated",
        "budgets.detail.upcomingFooter",
        "budgets.detail.row.unplanned",
      ]) {
        expect(translate(key, { month: "x" })).not.toBe(
          translateForLocale("fr", key, { month: "x" }),
        );
      }
    }
  });
});

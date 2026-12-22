import type { GuideLocale } from "./chrome";

type Localized = Record<GuideLocale, string>;

export interface BudgetApp {
  name: string;
  /** The app's own page where the price and features below were read. */
  source: string;
  price: Localized;
  languages: Localized;
  chf: Localized;
  bank: Localized;
  bestFor: Localized;
  limit: Localized;
}

/** Day the facts below were last read on each app's own site. */
export const BUDGET_APPS_CHECKED_AT = "2026-12-06";

const unverified: Localized = {
  fr: "Non vérifié",
  de: "Nicht geprüft",
  it: "Non verificato",
};

const allFour = "FR, DE, IT, EN";

// One source of facts for the French, German and Italian comparisons, so a
// price change lands on the three pages at once. A fact that the app's own
// site does not state stays `unverified` instead of being guessed.
export const BUDGET_APPS: readonly BudgetApp[] = [
  {
    name: "Pulpe",
    source: "https://apps.apple.com/ch/app/pulpe/id6758464920",
    price: {
      fr: "Gratuit, sans plafond ni pub",
      de: "Gratis, ohne Limit und Werbung",
      it: "Gratis, senza limiti né pubblicità",
    },
    languages: { fr: allFour, de: allFour, it: allFour },
    chf: { fr: "Oui, et EUR", de: "Ja, und EUR", it: "Sì, ed EUR" },
    bank: {
      fr: "Aucune, saisie à la main",
      de: "Keine, Eingabe von Hand",
      it: "Nessuno, inserimento manuale",
    },
    bestFor: {
      fr: "planifier l’année et voir le disponible des mois suivants, avec impôts, primes et vacances placés d’avance",
      de: "das Jahr planen und sehen, was in den nächsten Monaten bleibt, mit Steuern, Prämien und Ferien im Voraus eingeplant",
      it: "pianificare l’anno e vedere il disponibile dei mesi successivi, con imposte, premi e vacanze messi in anticipo",
    },
    limit: {
      fr: "pas de synchro bancaire ni d’import de relevés, pas de budget à plusieurs, app Android encore en test",
      de: "keine Bankensynchronisation, kein Import von Auszügen, kein gemeinsames Budget, Android-App noch im Test",
      it: "nessuna sincronizzazione bancaria né import di estratti, nessun budget condiviso, app Android ancora in test",
    },
  },
  {
    name: "BudgetCH",
    source: "https://budgetberatung.ch/budget-app",
    price: { fr: "Gratuit", de: "Gratis", it: "Gratis" },
    languages: { fr: allFour, de: allFour, it: allFour },
    chf: { fr: "Oui, seulement", de: "Ja, nur CHF", it: "Sì, solo CHF" },
    bank: {
      fr: "Aucune annoncée",
      de: "Keine angegeben",
      it: "Nessuno indicato",
    },
    bestFor: {
      fr: "tenir le budget du ménage avec l’outil des services de conseil en budget suisses",
      de: "das Haushaltsbudget mit dem Tool der Schweizer Budgetberatungen führen",
      it: "tenere il budget di casa con lo strumento delle consulenze budget svizzere",
    },
    limit: {
      fr: "francs suisses uniquement, centré sur le suivi du mois plus que sur la projection",
      de: "nur Franken, eher auf den laufenden Monat als auf die Vorschau ausgerichtet",
      it: "solo franchi svizzeri, centrato sul mese in corso più che sulla proiezione",
    },
  },
  {
    name: "BudgetHub",
    source: "https://budgethub.ch/preise",
    price: {
      fr: "Gratuit limité, puis 6.90 CHF/mois (solo) ou 11.90 CHF/mois (famille)",
      de: "Gratis begrenzt, dann 6.90 CHF/Monat (Einzeln) oder 11.90 CHF/Monat (Familie)",
      it: "Gratis limitato, poi 6.90 CHF/mese (singolo) o 11.90 CHF/mese (famiglia)",
    },
    languages: { fr: allFour, de: allFour, it: allFour },
    chf: {
      fr: "Oui, et EUR, USD",
      de: "Ja, und EUR, USD",
      it: "Sì, ed EUR, USD",
    },
    bank: {
      fr: "Pas de synchro, import CSV, camt.053 et PDF",
      de: "Kein Sync, Import CSV, camt.053 und PDF",
      it: "Nessuna sincronizzazione, import CSV, camt.053 e PDF",
    },
    bestFor: {
      fr: "importer ses relevés et ses QR-factures, avec un assistant IA",
      de: "Auszüge und QR-Rechnungen importieren, mit einem KI-Assistenten",
      it: "importare estratti e QR-fatture, con un assistente IA",
    },
    limit: {
      fr: "offre gratuite plafonnée (5 scans et 10 crédits IA par mois), app web installable plutôt qu’app des stores",
      de: "Gratisangebot gedeckelt (5 Scans und 10 KI-Credits pro Monat), installierbare Web-App statt Store-App",
      it: "offerta gratuita limitata (5 scansioni e 10 crediti IA al mese), web app installabile invece di un’app degli store",
    },
  },
  {
    name: "Finch",
    source: "https://finch-agent.ch",
    price: {
      fr: "Gratuit avec 2 banques, puis 5 ou 15 CHF/mois",
      de: "Gratis mit 2 Banken, dann 5 oder 15 CHF/Monat",
      it: "Gratis con 2 banche, poi 5 o 15 CHF/mese",
    },
    languages: unverified,
    chf: { fr: "Oui", de: "Ja", it: "Sì" },
    bank: {
      fr: "Synchro (UBS, PostFinance, Revolut, Wise…), Raiffeisen à la main",
      de: "Sync (UBS, PostFinance, Revolut, Wise…), Raiffeisen von Hand",
      it: "Sincronizzazione (UBS, PostFinance, Revolut, Wise…), Raiffeisen a mano",
    },
    bestFor: {
      fr: "voir ses comptes suisses synchronisés au même endroit",
      de: "die eigenen Schweizer Konten synchronisiert an einem Ort sehen",
      it: "vedere i propri conti svizzeri sincronizzati in un unico posto",
    },
    limit: {
      fr: "connexions payantes au-delà de deux banques, accès à tes comptes nécessaire pour la synchro",
      de: "ab der dritten Bank kostenpflichtig, für den Sync braucht die App Zugriff auf deine Konten",
      it: "a pagamento oltre due banche, per la sincronizzazione serve l’accesso ai tuoi conti",
    },
  },
  {
    name: "MoneyControl",
    source:
      "https://apps.apple.com/ch/app/haushaltsbuch-moneycontrol/id465909912",
    price: {
      fr: "Gratuit jusqu’à 20 écritures/mois, Premium 11 CHF (App Store)",
      de: "Gratis bis 20 Buchungen/Monat, Premium 11 CHF (App Store)",
      it: "Gratis fino a 20 movimenti/mese, Premium 11 CHF (App Store)",
    },
    languages: {
      fr: `${allFour} et 23 autres`,
      de: `${allFour} und 23 weitere`,
      it: `${allFour} e altre 23`,
    },
    chf: unverified,
    bank: {
      fr: "Aucune synchro annoncée",
      de: "Kein Sync angegeben",
      it: "Nessuna sincronizzazione indicata",
    },
    bestFor: {
      fr: "tenir un livre de ménage sur iPhone, avec des écritures récurrentes",
      de: "ein Haushaltsbuch auf dem iPhone führen, mit wiederkehrenden Buchungen",
      it: "tenere un libro di casa su iPhone, con movimenti ricorrenti",
    },
    limit: {
      fr: "20 écritures par mois en gratuit, version web payante à part",
      de: "20 Buchungen pro Monat gratis, Web-Version separat kostenpflichtig",
      it: "20 movimenti al mese gratis, versione web a pagamento a parte",
    },
  },
  {
    name: "Finudy",
    source: "https://finudy.com/",
    price: {
      fr: "Gratuit, sans pub",
      de: "Gratis, ohne Werbung",
      it: "Gratis, senza pubblicità",
    },
    languages: {
      fr: `${allFour} et 18 autres`,
      de: `${allFour} und 18 weitere`,
      it: `${allFour} e altre 18`,
    },
    chf: {
      fr: "Oui, plusieurs devises",
      de: "Ja, mehrere Währungen",
      it: "Sì, più valute",
    },
    bank: {
      fr: "Aucune, tickets de caisse",
      de: "Keine, Kassenzettel",
      it: "Nessuno, scontrini",
    },
    bestFor: {
      fr: "scanner ses tickets de caisse et suivre les dépenses du ménage",
      de: "Kassenzettel scannen und die Haushaltsausgaben verfolgen",
      it: "scansionare gli scontrini e seguire le spese di casa",
    },
    limit: {
      fr: "centré sur les tickets, pas de lien bancaire",
      de: "auf Kassenzettel ausgerichtet, keine Bankanbindung",
      it: "centrato sugli scontrini, nessun collegamento bancario",
    },
  },
  {
    name: "YNAB",
    source: "https://www.ynab.com/pricing",
    price: {
      fr: "14.99 USD/mois ou 109 USD/an",
      de: "14.99 USD/Monat oder 109 USD/Jahr",
      it: "14.99 USD/mese o 109 USD/anno",
    },
    languages: { fr: "EN", de: "EN", it: "EN" },
    chf: unverified,
    bank: {
      fr: "Import direct pour certaines banques US, CA, UK et UE, pas la Suisse",
      de: "Direktimport für ausgewählte Banken in USA, CA, UK und EU, nicht Schweiz",
      it: "Import diretto per alcune banche USA, CA, UK e UE, non la Svizzera",
    },
    bestFor: {
      fr: "suivre la méthode du budget à base zéro",
      de: "der Nullbasis-Budgetmethode folgen",
      it: "seguire il metodo del budget a base zero",
    },
    limit: {
      fr: "interface en anglais uniquement, prix en dollars",
      de: "Oberfläche nur auf Englisch, Preis in Dollar",
      it: "interfaccia solo in inglese, prezzo in dollari",
    },
  },
  {
    name: "Actual Budget",
    source: "https://actualbudget.org/",
    price: {
      fr: "Gratuit, open source (MIT), auto-hébergé",
      de: "Gratis, Open Source (MIT), selbst gehostet",
      it: "Gratis, open source (MIT), self-hosted",
    },
    languages: {
      fr: "EN, traductions partielles",
      de: "EN, teilweise übersetzt",
      it: "EN, traduzioni parziali",
    },
    chf: {
      fr: "Toute devise, sans conversion",
      de: "Jede Währung, ohne Umrechnung",
      it: "Qualsiasi valuta, senza conversione",
    },
    bank: {
      fr: "GoCardless (UE, UK) et SimpleFIN (US, CA)",
      de: "GoCardless (EU, UK) und SimpleFIN (US, CA)",
      it: "GoCardless (UE, UK) e SimpleFIN (US, CA)",
    },
    bestFor: {
      fr: "garder ses données chez soi avec une app open source",
      de: "die eigenen Daten mit einer Open-Source-App selbst behalten",
      it: "tenere i propri dati in casa con un’app open source",
    },
    limit: {
      fr: "installation technique (serveur ou app de bureau), synchro bancaire non annoncée pour la Suisse",
      de: "technische Installation (Server oder Desktop-App), kein Bank-Sync für die Schweiz angegeben",
      it: "installazione tecnica (server o app desktop), sincronizzazione bancaria non indicata per la Svizzera",
    },
  },
  {
    name: "Goodbudget",
    source: "https://goodbudget.com/",
    price: {
      fr: "Gratuit limité, puis 10 $/mois ou 80 $/an",
      de: "Gratis begrenzt, dann 10 $/Monat oder 80 $/Jahr",
      it: "Gratis limitato, poi 10 $/mese o 80 $/anno",
    },
    languages: unverified,
    chf: unverified,
    bank: {
      fr: "Aucune annoncée",
      de: "Keine angegeben",
      it: "Nessuno indicato",
    },
    bestFor: {
      fr: "la méthode des enveloppes, partagée à deux",
      de: "die Umschlagmethode, zu zweit geteilt",
      it: "il metodo delle buste, condiviso in due",
    },
    limit: {
      fr: "un compte et 20 enveloppes en gratuit, prix en dollars",
      de: "ein Konto und 20 Umschläge gratis, Preis in Dollar",
      it: "un conto e 20 buste gratis, prezzo in dollari",
    },
  },
  {
    name: "Wallet (BudgetBakers)",
    source:
      "https://apps.apple.com/ch/app/wallet-budget-expense-tracker/id1032467659",
    price: {
      fr: "Gratuit, Premium de 6 à 50 CHF (App Store)",
      de: "Gratis, Premium von 6 bis 50 CHF (App Store)",
      it: "Gratis, Premium da 6 a 50 CHF (App Store)",
    },
    languages: {
      fr: `${allFour} et 44 autres`,
      de: `${allFour} und 44 weitere`,
      it: `${allFour} e altre 44`,
    },
    chf: unverified,
    bank: {
      fr: "Synchro annoncée, banques suisses non vérifiées",
      de: "Sync angegeben, Schweizer Banken nicht geprüft",
      it: "Sincronizzazione indicata, banche svizzere non verificate",
    },
    bestFor: {
      fr: "suivre plusieurs comptes dans une app très traduite",
      de: "mehrere Konten in einer breit übersetzten App verfolgen",
      it: "seguire più conti in un’app tradotta in molte lingue",
    },
    limit: {
      fr: "fonctions avancées en Premium, couverture des banques suisses à vérifier avant de payer",
      de: "erweiterte Funktionen nur mit Premium, Abdeckung der Schweizer Banken vor dem Kauf prüfen",
      it: "funzioni avanzate solo in Premium, copertura delle banche svizzere da verificare prima di pagare",
    },
  },
];

/** Apps that work without connecting a bank account, by manual entry or file import. */
export const NO_BANK_APPS = BUDGET_APPS.filter((app) =>
  [
    "Pulpe",
    "BudgetCH",
    "BudgetHub",
    "MoneyControl",
    "Finudy",
    "Goodbudget",
  ].includes(app.name),
);

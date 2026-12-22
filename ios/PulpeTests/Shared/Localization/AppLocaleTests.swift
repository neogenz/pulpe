import Foundation
@testable import Pulpe
import Testing

@Suite("AppLocale")
struct AppLocaleTests {
    @Test func uiLocale_keepsTheRegionWhenTheLanguageChanges() {
        let switched = AppLocale.uiLocale(for: .de, basedOn: Locale(identifier: "fr_CH"))

        #expect(switched.language.languageCode?.identifier == "de")
        #expect(switched.region?.identifier == "CH")
    }

    /// The reason `uiLocale` composes onto the current locale instead of building an
    /// identifier: a user who set a regional preference in iOS Settings keeps Swiss
    /// conventions after switching the app to German.
    @Test func uiLocale_keepsARegionalPreferenceOverride() {
        let switched = AppLocale.uiLocale(for: .de, basedOn: Locale(identifier: "en_US@rg=chzzzz"))

        #expect(switched.language.languageCode?.identifier == "de")
        #expect(switched.currency?.identifier == "CHF")
    }

    @Test(arguments: SupportedLocale.allCases)
    func uiLocale_carriesTheRequestedLanguage(_ language: SupportedLocale) {
        let resolved = AppLocale.uiLocale(for: language, basedOn: Locale(identifier: "fr_CH"))

        #expect(resolved.language.languageCode?.identifier == language.rawValue)
    }

    /// A server that learns a fifth language must not break a shipped binary.
    @Test func unknownLanguageCode_isNotASupportedLocale() {
        #expect(SupportedLocale(rawValue: "es") == nil)
        #expect(SupportedLocale.fallback == .fr)
    }

    /// Mirror of the webapp's `resolveStartupLanguage`: before any account exists, the
    /// first screen renders in the device language when the catalog ships it.
    @Test func detected_matchesTheFirstShippedDeviceLanguage() {
        #expect(AppLocale.detected(from: ["de-CH", "en-US"]) == .de)
        #expect(AppLocale.detected(from: ["it"]) == .it)
    }

    /// A Spanish-first device with German second lands on German — the ordered list is
    /// scanned the way bundle matching scans it, not truncated to the first entry.
    @Test func detected_skipsUnshippedLanguagesInsteadOfGivingUp() {
        #expect(AppLocale.detected(from: ["es-ES", "de-DE"]) == .de)
    }

    @Test func detected_fallsBackToFrenchWhenNoDeviceLanguageIsShipped() {
        #expect(AppLocale.detected(from: ["es-ES", "pt-BR"]) == .fr)
        #expect(AppLocale.detected(from: []) == .fr)
    }

    @Test func nativeNames_areWrittenInTheirOwnLanguage() {
        #expect(SupportedLocale.de.nativeName == "Deutsch")
        #expect(SupportedLocale.it.nativeName == "Italiano")
    }

    /// `String(localized:)` alone stays on the bundle language whatever locale it is
    /// handed; the resource-scoped lookup is what actually switches. If this fails, every
    /// out-of-tree string — notifications, widget entries, navigation titles — is French.
    @Test func string_resolvesAgainstTheRequestedLanguage() {
        let german = AppLocale.string("Préférences", locale: Locale(identifier: "de"))

        #expect(german == "Einstellungen")
    }

    @Test func interpolatedPeriodCount_usesTheCatalogPluralRules() {
        let english = Locale(identifier: "en")

        #expect(AppLocale.string("\(1) périodes", locale: english) == "1 period")
        #expect(AppLocale.string("\(4) périodes", locale: english) == "4 periods")
    }

    @Test func pointedCount_agreesInItalianAndFrench() {
        #expect(AppLocale.string("\(1) pointées", locale: Locale(identifier: "it")) == "1 spuntata")
        #expect(AppLocale.string("\(2) pointées", locale: Locale(identifier: "it")) == "2 spuntate")
        #expect(AppLocale.string("\(1) pointées", locale: Locale(identifier: "fr")) == "1 pointée")
    }

    @Test func attributed_parsesTheMarkdownOfTheRequestedLanguage() {
        let amount = "120 CHF"
        let german = AppLocale.attributed("Reste **\(amount)**", locale: Locale(identifier: "de"))
        let bold = german.runs.first { $0.inlinePresentationIntent == .stronglyEmphasized }

        #expect(!String(german.characters).contains("*"))
        #expect(!String(german.characters).hasPrefix("Reste "))
        #expect(bold.map { String(german[$0.range].characters) } == amount)
    }

    @Test func string_fallsBackToFrenchForAnUntranslatedKey() {
        let key: String.LocalizationValue = "Pulpe"

        #expect(AppLocale.string(key, locale: Locale(identifier: "de")) == "Pulpe")
    }

    /// Texts that reached the screen in French in every language, their key missing from the catalog.
    @Test(arguments: [SupportedLocale.de, .en, .it])
    func textsOnceMissingFromTheCatalog_areTranslated(_ language: SupportedLocale) {
        let texts: [String.LocalizationValue] = [
            "Ton budget «\u{00A0}\("octobre")\u{00A0}»",
            "Pointer un mouvement",
            """
            Dès qu'un mouvement est passé sur ton compte, touche le rond devant sa ligne. \
            Pulpe garde le fil de ce qui est réel.
            """,
            "Choisis un mois",
            "Préparation de tes objectifs",
            "Préparation de ton objectif",
            "Appuie pour l'afficher à côté",
            "Chargement de tes connexions...",
            "Aucun assistant branché",
            """
            Tu peux brancher Pulpe dans ChatGPT ou Claude pour gérer ton budget en parlant. \
            Rien n'est partagé tant que tu n'as rien autorisé.
            """,
            "\("ChatGPT") · autorisé le \("1.12.2026")",
            """
            \("ChatGPT") ne pourra plus lire ni modifier ton budget. \
            Pour le rebrancher, il faudra l'autoriser à nouveau avec ton code.
            """,
            "Aucune action pour l'instant.",
            "Impossible de charger les dernières actions.",
            "Lecture seule",
            "Lecture et écriture",
        ]
        for text in texts {
            let french = AppLocale.string(text, locale: Locale(identifier: "fr_CH"))
            let translated = AppLocale.string(text, locale: AppLocale.uiLocale(for: language))
            #expect(translated != french, "\(french)")
        }
    }
}

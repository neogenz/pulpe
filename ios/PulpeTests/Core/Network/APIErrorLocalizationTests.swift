import Foundation
@testable import Pulpe
import Testing

/// Lot A moved every error message into the String Catalog. These assert the three
/// behaviours that fail silently: a translated key resolves, server-authored text is
/// left alone, and a plural picks its language's own rule.
@Suite("Localized error messages")
struct APIErrorLocalizationTests {
    private let german = AppLocale.uiLocale(for: .de)
    private let italian = AppLocale.uiLocale(for: .it)

    @Test func message_knownCase_resolvesInTheRequestedLanguage() {
        #expect(APIError.unauthorized.message(in: german) == "Sitzung abgelaufen — melde dich neu an, um fortzufahren")
        #expect(APIError.notFound.message(in: italian) == "Risorsa non trovata — riprova o aggiorna l'app")
    }

    /// The backend answers in the account language and we have no key for a sentence we
    /// did not write, so these two cases must not go through the catalog at all.
    @Test func message_serverAuthoredText_passesThroughUntouched() {
        let fromServer = "Le serveur a répondu ceci"

        #expect(APIError.serverError(message: fromServer).message(in: german) == fromServer)
        #expect(APIError.conflict(message: fromServer).message(in: german) == fromServer)
    }

    /// These two codes carry an English technical message; showing it would leak plumbing.
    @Test func from_technicalBackendCodes_mapToLocalizedCases() {
        guard case .validationError(let details) = APIError.from(
            code: "ERR_ZOD_VALIDATION_FAILED",
            message: "Request validation failed",
            statusCode: 400
        ) else {
            Issue.record("Expected a validation error")
            return
        }
        #expect(details == [AppLocale.string("Quelque chose ne colle pas — vérifie ta saisie")])

        guard case .notFound = APIError.from(code: "HTTP_404", message: "Cannot GET /v1/old", statusCode: 404) else {
            Issue.record("Expected not found")
            return
        }
    }

    @Test func message_interpolatedCase_keepsItsArgument() {
        #expect(APIError.unknown(statusCode: 503).message(in: german) == "Etwas hat nicht geklappt (Code: 503)")
    }

    @Test func authErrorLocalizer_resolvesInTheRequestedLanguage() {
        let message = AuthErrorLocalizer.localize(
            APIError.networkError(URLError(.notConnectedToInternet)),
            in: german
        )

        #expect(message == "Verbindung nicht möglich, prüf deine Internetverbindung")
    }

    /// The tag summary used to pick its form with a `count == 1` ternary, which is the
    /// French rule applied to every language. German separates Tag from Tags on the same
    /// boundary, so a wrong rule set here would still read right — hence both forms.
    @Test func tagCount_usesThePluralRuleOfEachLanguage() {
        #expect(AppLocale.string("\(1) tags", locale: german) == "1 Tag")
        #expect(AppLocale.string("\(4) tags", locale: german) == "4 Tags")
        #expect(AppLocale.string("\(1) tags", locale: AppLocale.uiLocale(for: .fr)) == "1 tag")
        #expect(AppLocale.string("\(4) tags", locale: AppLocale.uiLocale(for: .fr)) == "4 tags")
    }

    /// Keys the later lots have not reached yet must render the French source, never a raw
    /// key. The second literal is deliberately absent from the catalog — the catalog is
    /// only synced from the app target, so this file cannot add it.
    @Test func keyWithoutAGermanTranslation_fallsBackToFrench() {
        #expect(AppLocale.string("Aucun objectif", locale: german) == "Kein Sparziel")
        #expect(
            AppLocale.string("Une phrase absente du catalogue", locale: german)
                == "Une phrase absente du catalogue"
        )
    }

    /// Every `ERR_ASSET_*` code shows its own sentence, never the server's English message.
    @Test(arguments: [
        ("ERR_ASSET_NOT_FOUND", "Cet élément est introuvable — il a peut-être déjà été supprimé"),
        ("ERR_ASSET_CATEGORY_NOT_FOUND", "Ce type est introuvable — il a peut-être déjà été supprimé"),
        (
            "ERR_ASSET_CATEGORY_NOT_EMPTY",
            "Ce type contient encore des éléments — déplace-les d'abord vers un autre type"
        ),
        ("ERR_ASSET_CATEGORY_DUPLICATE", "Un type porte déjà ce nom"),
        ("ERR_ASSET_VALUE_INVALID", "Cette valeur n'est pas valide — une dette ne peut pas être négative"),
        ("ERR_ASSET_FETCH_FAILED", "Impossible de charger ton patrimoine — réessaie"),
        ("ERR_ASSET_CREATE_FAILED", "L'ajout a échoué — réessaie"),
        ("ERR_ASSET_UPDATE_FAILED", "La modification a échoué — réessaie"),
        ("ERR_ASSET_DELETE_FAILED", "La suppression a échoué — réessaie"),
        (
            "ERR_ASSET_FUNDING_NEEDS_BUDGET",
            "Ce mois n'a pas encore de budget : crée-le d'abord, ou réponds « Non »."
        ),
    ])
    func from_assetCode_mapsToItsFrenchMessage_andTranslatesElsewhere(code: String, french: String) {
        let error = APIError.from(code: code, message: "English server message", statusCode: 400)

        #expect(error.message(in: AppLocale.uiLocale(for: .fr)) == french)
        for locale in [german, italian, AppLocale.uiLocale(for: .en)] {
            #expect(error.message(in: locale) != french)
        }
    }

    @Test func from_unknownAssetCode_fallsBackToServerMessage() {
        let error = APIError.from(code: "ERR_ASSET_SOMETHING", message: "Server says", statusCode: 400)

        #expect(error.message(in: german) == "Server says")
    }

    @Test(arguments: [
        (URLError.Code.notConnectedToInternet, "Connexion impossible, vérifie ta connexion internet"),
        (.timedOut, "Connexion impossible, vérifie ta connexion internet"),
        (.cannotFindHost, "Cette ressource n'existe plus — rafraîchis la page"),
        (.cancelled, "Quelque chose n'a pas fonctionné, réessaie"),
    ])
    func aNetworkErrorSaysWhatToDo(code: URLError.Code, expected: String) {
        #expect(DomainErrorLocalizer.localize(URLError(code), in: Locale(identifier: "fr")) == expected)
    }

    @Test func anUnreadableAnswerSaysSo() {
        let unreadable = DecodingError.dataCorrupted(.init(codingPath: [], debugDescription: ""))
        let message = DomainErrorLocalizer.localize(unreadable, in: Locale(identifier: "fr"))
        #expect(message == "Les données reçues sont illisibles — réessaie")
    }
}

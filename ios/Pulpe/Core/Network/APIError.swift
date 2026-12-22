import Foundation

/// API error types with French localized messages
enum APIError: LocalizedError {
    case invalidURL
    case invalidResponse
    case unauthorized
    case forbidden
    case notFound
    case conflict(message: String)
    case validationError(details: [String])
    case serverError(message: String)
    case networkError(Error)
    case decodingError(Error)
    case unknown(statusCode: Int)

    // MARK: - Known Error Codes

    case budgetAlreadyExists
    case templateNotFound
    case templateLimitReached
    case invalidCredentials
    case userAlreadyExists
    case weakPassword
    case rateLimited
    case suggestionDailyLimit
    case maintenance
    case clientKeyInvalid
    case recoveryKeyInvalid
    case recoveryKeyNotConfigured
    case rekeyPartialFailure
    case savingsWithdrawalMonthUnprovisionable
    case savingsWithdrawalGroupNotFound
    case savingsWithdrawalConflict
    case savingsWithdrawalRecalculationFailed
    case savingsGoalBaselineRecalculationFailed
    case savingsGoalGenerationStopRecalculationFailed
    case savingsGoalReconciliationRequired
    case savingsGoalReconciliationConflict
    case savingsGoalReconciliationFailed
    case savingsGoalReconciliationRecalculationFailed
    case savingsGoalPlanConflict
    case savingsGoalNotFound
    case savingsGoalLineOutsideHorizon
    case savingsGoalDeletionImpactChanged
    case savingsGoalDeletionRecalculationFailed
    case savingsGoalWithdrawalInsufficientBalance
    case savingsGoalWithdrawalConflict
    case savingsGoalWithdrawalTransactionInvalid
    case tagAlreadyExists
    case assetNotFound
    case assetCategoryNotFound
    case assetCategoryNotEmpty
    case assetCategoryDuplicate
    case assetValueInvalid
    case assetFetchFailed
    case assetCreateFailed
    case assetUpdateFailed
    case assetDeleteFailed
    case assetFundingNeedsBudget

    var errorDescription: String? {
        message(in: AppLocale.currentUILocale)
    }

    /// The user-facing message in an explicit language.
    ///
    /// `errorDescription` reads the language chosen in the app, which is global state — a
    /// test asserting a French message would then depend on no other suite having switched
    /// language meanwhile. Tests call this with a pinned locale instead.
    func message(in locale: Locale) -> String {
        // Server-authored text passes through untouched: the backend already answers in the
        // account language, and we have no key for a message we did not write.
        switch self {
        case .conflict(let message):
            return message
        case .validationError(let details):
            return details.joined(separator: "\n")
        case .serverError(let message):
            return message
        case .unknown(let code):
            return AppLocale.string("Quelque chose n'a pas fonctionné (code: \(code))", locale: locale)
        default:
            return AppLocale.string(catalogKey, locale: locale)
        }
    }

    /// Split from `message(in:)` so neither half trips the cyclomatic-complexity budget.
    private var catalogKey: String.LocalizationValue {
        switch self {
        case .invalidURL:
            return "L'adresse n'est pas valide — vérifie le lien"
        case .invalidResponse:
            return "Le serveur a répondu de façon inattendue — réessaie"
        case .unauthorized:
            return "Session expirée — reconnecte-toi pour continuer"
        case .forbidden:
            return "Tu n'as pas accès à cette ressource"
        case .notFound:
            return "Ressource introuvable — réessaie ou mets l'app à jour"
        case .networkError:
            return "Connexion impossible — vérifie ta connexion internet"
        case .decodingError:
            return "Les données reçues sont illisibles — réessaie"

        // Known error codes
        case .budgetAlreadyExists:
            return "Un budget existe déjà pour cette période — choisis un autre mois"
        case .templateNotFound:
            return "Ce modèle n'existe plus — choisis-en un autre"
        case .templateLimitReached:
            return "Tu as atteint la limite de 5 modèles — supprime-en un pour en créer un nouveau"
        case .invalidCredentials:
            return "Email ou mot de passe incorrect — on réessaie ?"
        case .userAlreadyExists:
            return "Cet email est déjà utilisé — connecte-toi ou utilise un autre"
        case .weakPassword:
            return "8 caractères minimum pour sécuriser ton compte"
        case .rateLimited:
            return "Trop de tentatives — patiente quelques minutes"
        case .suggestionDailyLimit:
            return "Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain."
        case .maintenance:
            return "Application en maintenance — réessaie dans quelques instants"
        case .clientKeyInvalid:
            return "Ton code d'accès a été modifié — saisis ton nouveau code"
        case .recoveryKeyInvalid:
            return "Clé de récupération invalide — vérifie que tu as bien copié la clé"
        case .recoveryKeyNotConfigured:
            return "Aucune clé de récupération n'est enregistrée — génère-en une depuis « Clé de récupération »."
        case .rekeyPartialFailure:
            return "Le changement de PIN a réussi mais la clé de récupération n'a pas pu être mise à jour"

        // Savings withdrawal (PUL-292) — copy aligned with the webapp fr.json.
        case .savingsWithdrawalMonthUnprovisionable:
            return "Le mois suivant n'a pas de modèle par défaut — impossible d'y placer le remboursement"
        case .savingsWithdrawalGroupNotFound:
            return "Cette pioche est introuvable — elle a peut-être déjà été supprimée"
        case .savingsWithdrawalConflict:
            return "Une pioche est déjà en place pour ce mois"
        case .savingsWithdrawalRecalculationFailed:
            return """
                La pioche a bien été créée, mais les soldes n'ont pas pu être actualisés — \
                recharge la page sans relancer la pioche
                """
        case .savingsGoalBaselineRecalculationFailed:
            return """
                L'objectif et sa prévision mensuelle ont bien été créés, mais les soldes \
                n'ont pas pu être actualisés — recharge la page sans recréer l'objectif
                """
        case .savingsGoalGenerationStopRecalculationFailed:
            return """
                La décision a bien été enregistrée, mais les soldes n'ont pas pu être actualisés — \
                recharge la page sans réessayer
                """
        case .savingsGoalReconciliationRequired:
            return "Les prévisions liées ont changé — choisis à nouveau comment les traiter"
        case .savingsGoalReconciliationConflict:
            return "Les prévisions liées ont changé depuis l'aperçu — vérifie la nouvelle liste"
        case .savingsGoalReconciliationFailed:
            return "Impossible de modifier l'échéance et ses prévisions — réessaie"
        case .savingsGoalReconciliationRecalculationFailed:
            return """
                L'échéance a bien été modifiée, mais les soldes n'ont pas pu être actualisés — \
                recharge sans réessayer
                """
        case .savingsGoalPlanConflict:
            return "Ton plan a changé entre-temps — vérifie les données actualisées et relance la simulation"
        case .savingsGoalNotFound:
            return "Cet objectif n'existe plus"
        case .savingsGoalLineOutsideHorizon:
            return """
                Cette épargne tombe après l'échéance de ton objectif — \
                repousse l'échéance ou choisis un autre objectif
                """
        case .savingsGoalDeletionImpactChanged:
            return """
                Les éléments rattachés ont changé entre-temps — \
                vérifie le nouvel impact avant de confirmer
                """
        case .savingsGoalDeletionRecalculationFailed:
            return """
                L'objectif et les éléments choisis ont bien été supprimés, mais les soldes \
                n'ont pas pu être actualisés — recharge les budgets sans relancer la suppression
                """

        // Savings-goal withdrawals (PUL-329) — copy aligned with the webapp fr.json.
        case .savingsGoalWithdrawalInsufficientBalance:
            return "Cet objectif n'a pas assez d'argent pour ce montant — vérifie le disponible affiché"
        case .savingsGoalWithdrawalConflict:
            return "Cet objectif vient de bouger — recharge le disponible et réessaie"
        case .savingsGoalWithdrawalTransactionInvalid:
            return "Un revenu venant d'un objectif reste un revenu : son type et son origine ne peuvent pas changer"
        case .tagAlreadyExists:
            return "Un tag porte déjà ce nom — choisis-en un autre"

        // Net worth (PUL-366) — copy aligned with the webapp fr.json.
        case .assetNotFound:
            return "Cet élément est introuvable — il a peut-être déjà été supprimé"
        case .assetCategoryNotFound:
            return "Ce type est introuvable — il a peut-être déjà été supprimé"
        case .assetCategoryNotEmpty:
            return "Ce type contient encore des éléments — déplace-les d'abord vers un autre type"
        case .assetCategoryDuplicate:
            return "Un type porte déjà ce nom"
        case .assetValueInvalid:
            return "Cette valeur n'est pas valide — une dette ne peut pas être négative"
        case .assetFetchFailed:
            return "Impossible de charger ton patrimoine — réessaie"
        case .assetCreateFailed:
            return "L'ajout a échoué — réessaie"
        case .assetUpdateFailed:
            return "La modification a échoué — réessaie"
        case .assetDeleteFailed:
            return "La suppression a échoué — réessaie"
        case .assetFundingNeedsBudget:
            return "Ce mois n'a pas encore de budget : crée-le d'abord, ou réponds « Non »."

        // Answered by `message(in:)` before it reaches this table. Listed one by one rather
        // than under a `default` so a new case has to state which half it belongs to.
        case .conflict, .validationError, .serverError, .unknown:
            return "Quelque chose n'a pas fonctionné"
        }
    }

    /// URLSession cancellation (Code=-999) is thrown as NSError, not Swift CancellationError.
    var isCancellation: Bool {
        if case .networkError(let inner) = self {
            let nsError = inner as NSError
            return nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled
        }
        return false
    }

    private static let codeMapping: [String: APIError] = [
        "ERR_BUDGET_ALREADY_EXISTS": .budgetAlreadyExists,
        "ERR_TEMPLATE_NOT_FOUND": .templateNotFound,
        "ERR_TEMPLATE_LIMIT_REACHED": .templateLimitReached,
        "invalid_credentials": .invalidCredentials,
        "Invalid login credentials": .invalidCredentials,
        "user_already_exists": .userAlreadyExists,
        "User already registered": .userAlreadyExists,
        "weak_password": .weakPassword,
        "over_request_rate_limit": .rateLimited,
        // The per-route throttler has no code of its own.
        "HTTP_429": .rateLimited,
        "ERR_SUGGESTION_DAILY_LIMIT": .suggestionDailyLimit,
        "MAINTENANCE": .maintenance,
        // Nest's route-not-found 404: its "Cannot GET …" message is plumbing, not copy.
        "HTTP_404": .notFound,
        "ERR_ENCRYPTION_KEY_CHECK_FAILED": .clientKeyInvalid,
        "ERR_RECOVERY_KEY_INVALID": .recoveryKeyInvalid,
        "ERR_RECOVERY_KEY_NOT_CONFIGURED": .recoveryKeyNotConfigured,
        "ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE": .rekeyPartialFailure,
        "ERR_SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE": .savingsWithdrawalMonthUnprovisionable,
        "ERR_SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND": .savingsWithdrawalGroupNotFound,
        "ERR_SAVINGS_WITHDRAWAL_CONFLICT": .savingsWithdrawalConflict,
        "ERR_SAVINGS_WITHDRAWAL_RECALCULATION_FAILED": .savingsWithdrawalRecalculationFailed,
        "ERR_SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED": .savingsGoalBaselineRecalculationFailed,
        "ERR_SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED": .savingsGoalGenerationStopRecalculationFailed,
        "ERR_SAVINGS_GOAL_RECONCILIATION_REQUIRED": .savingsGoalReconciliationRequired,
        "ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT": .savingsGoalReconciliationConflict,
        "ERR_SAVINGS_GOAL_RECONCILIATION_FAILED": .savingsGoalReconciliationFailed,
        "ERR_SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED": .savingsGoalReconciliationRecalculationFailed,
        "ERR_SAVINGS_GOAL_NOT_FOUND": .savingsGoalNotFound,
        "ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON": .savingsGoalLineOutsideHorizon,
        "ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED": .savingsGoalDeletionImpactChanged,
        "ERR_SAVINGS_GOAL_DELETION_RECALCULATION_FAILED": .savingsGoalDeletionRecalculationFailed,
        "ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE": .savingsGoalWithdrawalInsufficientBalance,
        "ERR_SAVINGS_GOAL_WITHDRAWAL_CONFLICT": .savingsGoalWithdrawalConflict,
        "ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID": .savingsGoalWithdrawalTransactionInvalid,
        "ERR_TAG_ALREADY_EXISTS": .tagAlreadyExists,
        "ERR_ASSET_NOT_FOUND": .assetNotFound,
        "ERR_ASSET_CATEGORY_NOT_FOUND": .assetCategoryNotFound,
        "ERR_ASSET_CATEGORY_NOT_EMPTY": .assetCategoryNotEmpty,
        "ERR_ASSET_CATEGORY_DUPLICATE": .assetCategoryDuplicate,
        "ERR_ASSET_VALUE_INVALID": .assetValueInvalid,
        "ERR_ASSET_FETCH_FAILED": .assetFetchFailed,
        "ERR_ASSET_CREATE_FAILED": .assetCreateFailed,
        "ERR_ASSET_UPDATE_FAILED": .assetUpdateFailed,
        "ERR_ASSET_DELETE_FAILED": .assetDeleteFailed,
        "ERR_ASSET_FUNDING_NEEDS_BUDGET": .assetFundingNeedsBudget,
    ]

    /// Create APIError from server error code
    static func from(code: String?, message: String?, statusCode: Int? = nil) -> APIError {
        guard let code else {
            return .serverError(message: message ?? AppLocale.string("Quelque chose n'a pas fonctionné"))
        }

        if code == "ERR_SAVINGS_GOAL_PLAN_CONFLICT" {
            guard statusCode == 409 else {
                return .serverError(message: message ?? code)
            }
            return .savingsGoalPlanConflict
        }

        // The backend message names the failure in English; the user needs to fix the input.
        if code == "ERR_ZOD_VALIDATION_FAILED" {
            return .validationError(details: [AppLocale.string("Quelque chose ne colle pas — vérifie ta saisie")])
        }

        if let error = codeMapping[code] {
            return error
        }

        return .serverError(message: message ?? code)
    }
}

extension APIError {
    var requiresSavingsGoalPlanRefresh: Bool {
        if case .savingsGoalPlanConflict = self { return true }
        return false
    }

    var requiresSavingsGoalReconciliationRefresh: Bool {
        switch self {
        case .savingsGoalReconciliationRequired, .savingsGoalReconciliationConflict:
            true
        default:
            false
        }
    }

    /// The refusal proves the balances on screen are stale (PUL-329).
    var requiresWithdrawalOptionsRefresh: Bool {
        switch self {
        case .savingsGoalWithdrawalInsufficientBalance, .savingsGoalWithdrawalConflict:
            true
        default:
            false
        }
    }
}

extension NSError {
    var isURLCancellation: Bool {
        domain == NSURLErrorDomain && code == NSURLErrorCancelled
    }
}

extension Error {
    /// Returns true for Swift CancellationError OR URLSession cancellation (Code=-999).
    var isCancellationOrURLCancellation: Bool {
        self is CancellationError || (self as? APIError)?.isCancellation == true ||
            (self as NSError).isURLCancellation
    }
}

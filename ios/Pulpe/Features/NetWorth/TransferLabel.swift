import Foundation

extension AssetTransfer.Label {
    /// « Virement vers Revolut », « Virement d'Épargne », « Création de Chantier Martin »: the
    /// server decides who is named and whether the French « de » elides; the app only maps that to
    /// its catalog. The server's own `name` for a transfer is a fallback for older apps, never shown.
    func text(language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        guard let name else {
            return switch kind {
            case .to: AppLocale.string("Virement vers un compte supprimé", locale: locale)
            case .from: AppLocale.string("Virement d'un compte supprimé", locale: locale)
            case .creation: AppLocale.string("Création d'un compte supprimé", locale: locale)
            }
        }
        return switch (kind, nameStartsWithVowel) {
        case (.to, _): AppLocale.string("Virement vers \(name)", locale: locale)
        case (.from, false): AppLocale.string("Virement de \(name)", locale: locale)
        case (.from, true): AppLocale.string("Virement d'\(name)", locale: locale)
        case (.creation, false): AppLocale.string("Création de \(name)", locale: locale)
        case (.creation, true): AppLocale.string("Création d'\(name)", locale: locale)
        }
    }
}

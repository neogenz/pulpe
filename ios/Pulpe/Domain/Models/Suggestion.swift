import Foundation

enum SuggestionCategory: String, CaseIterable, Codable, Identifiable, Sendable {
    case idea
    case problem
    case question

    var id: String { rawValue }

    var title: String {
        switch self {
        case .idea: AppLocale.string("Une idée")
        case .problem: AppLocale.string("Un problème")
        case .question: AppLocale.string("Une question")
        }
    }
}

struct SuggestionSubmission: Codable, Equatable, Sendable {
    let category: SuggestionCategory?
    let message: String
    let platform: String
    let appVersion: String
    let screen: String
}

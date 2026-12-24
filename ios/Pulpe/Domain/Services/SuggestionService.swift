import Foundation

actor SuggestionService {
    static let shared = SuggestionService()

    private let apiClient: APIClient

    init(apiClient: APIClient = .shared) {
        self.apiClient = apiClient
    }

    func submit(_ suggestion: SuggestionSubmission) async throws {
        try await apiClient.requestVoid(.suggestion, body: suggestion, method: .post)
    }
}

import Foundation

/// Generic API response wrapper matching backend format
struct APIResponse<T: Decodable>: Decodable {
    let success: Bool
    let data: T?
    let error: String?
    let message: String?
    let code: String?

    enum CodingKeys: String, CodingKey {
        case success, data, error, message, code
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)

        success = try container.decode(Bool.self, forKey: .success)
        error = try container.decodeIfPresent(String.self, forKey: .error)
        message = try container.decodeIfPresent(String.self, forKey: .message)
        code = try container.decodeIfPresent(String.self, forKey: .code)

        // Only decode data if success is true
        if success {
            data = try container.decodeIfPresent(T.self, forKey: .data)
        } else {
            data = nil
        }
    }
}

import Foundation

struct Tag: Codable, Sendable, Identifiable, Equatable {
    let id: String
    let name: String
}

struct TagCreate: Encodable, Sendable {
    let name: String
}

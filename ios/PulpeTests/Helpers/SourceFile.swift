import Foundation

/// The app's own sources, for the rules no value can show. Paths are relative to `ios/`.
enum SourceFile {
    static let iosRoot = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent() // Helpers/
        .deletingLastPathComponent() // PulpeTests/
        .deletingLastPathComponent()

    static func read(_ path: String) throws -> String {
        try String(contentsOf: iosRoot.appendingPathComponent(path), encoding: .utf8)
    }

    /// Empty when the folder is gone, so a scan must also check that it found something.
    static func swiftFiles(under folder: String) -> [URL] {
        let files = FileManager.default.enumerator(
            at: iosRoot.appendingPathComponent(folder), includingPropertiesForKeys: nil
        )
        return files?.compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" } ?? []
    }
}

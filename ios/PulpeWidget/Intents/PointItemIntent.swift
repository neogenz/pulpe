import AppIntents

/// Points a line from the widget. A `LiveActivityIntent` runs in the app's process, so the
/// widget extension never holds the client key or the session.
struct PointItemIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pointer"
    static let openAppWhenRun = false
    static let isDiscoverable = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Identifiant")
    var itemId: String

    @Parameter(title: "Origine")
    var origin: String

    init() {}

    init(item: WidgetToPointItem) {
        itemId = item.id
        origin = item.origin.rawValue
    }

    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        if let origin = WidgetToPointItem.Origin(rawValue: origin) {
            try await WidgetPointingService().point(id: itemId, origin: origin)
        }
        #endif
        return .result()
    }
}

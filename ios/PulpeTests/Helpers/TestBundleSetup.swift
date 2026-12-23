import Foundation
import Testing
import UserNotifications

/// Created by XCTest when it loads this bundle, before any test (`NSPrincipalClass`).
///
/// Every end of session removes its reminders through a call that waits for the simulator's
/// notification service. When that service stops answering, the calls hold every thread Swift
/// gives to tasks and the whole suite freezes, so tests never reach it.
@objc(TestBundleSetup)
final class TestBundleSetup: NSObject {
    static let removals: [Selector] = [
        #selector(UNUserNotificationCenter.removePendingNotificationRequests(withIdentifiers:)),
        #selector(UNUserNotificationCenter.removeDeliveredNotifications(withIdentifiers:)),
        #selector(UNUserNotificationCenter.removeAllPendingNotificationRequests),
        #selector(UNUserNotificationCenter.removeAllDeliveredNotifications),
    ]
    nonisolated(unsafe) static let ignoresRemoval = imp_implementationWithBlock(
        { _ in } as @convention(block) (AnyObject) -> Void
    )

    override init() {
        super.init()
        for removal in Self.removals {
            guard let method = class_getInstanceMethod(UNUserNotificationCenter.self, removal) else { continue }
            method_setImplementation(method, Self.ignoresRemoval)
        }
    }
}

struct TestBundleSetupTests {
    @Test(arguments: TestBundleSetup.removals)
    func removingRemindersNeverReachesTheSystem(removal: Selector) {
        #expect(class_getMethodImplementation(UNUserNotificationCenter.self, removal) == TestBundleSetup.ignoresRemoval)
    }
}

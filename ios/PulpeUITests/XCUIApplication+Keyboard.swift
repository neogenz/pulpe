import XCTest

extension XCUIApplication {
    /// Opens the on-screen keyboard on `field`. What an earlier test typed can leave it under the
    /// screen, and a second touch brings it back. With a hardware keyboard connected it stays there.
    func openKeyboard(on field: XCUIElement, at offset: CGVector = CGVector(dx: 0.5, dy: 0.5)) throws -> XCUIElement {
        let keyboard = keyboards.firstMatch
        for _ in 0..<2 {
            field.coordinate(withNormalizedOffset: offset).tap()
            if keyboard.wait(for: \.isHittable, toEqual: true, timeout: 5) { return keyboard }
        }
        XCTAssertTrue(keyboard.exists, "The field did not take the focus")
        throw XCTSkip("A hardware keyboard is connected to the simulator")
    }
}

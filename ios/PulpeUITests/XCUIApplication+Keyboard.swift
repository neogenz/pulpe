import XCTest

extension XCUIApplication {
    /// Opens the on-screen keyboard on `field`. What a test typed, here or earlier, can leave it
    /// under the screen, and a second touch brings it back. With a hardware keyboard it stays there.
    func openKeyboard(on field: XCUIElement, at offset: CGVector = CGVector(dx: 0.5, dy: 0.5)) throws -> XCUIElement {
        let keyboard = keyboards.firstMatch
        for _ in 0..<2 {
            field.coordinate(withNormalizedOffset: offset).tap()
            XCTAssertTrue(keyboard.waitForExistence(timeout: 5), "The field did not take the focus")
            if keyboard.wait(for: \.isHittable, toEqual: true, timeout: 5) { return keyboard }
        }
        throw XCTSkip("The keyboard stayed under the screen: is a hardware keyboard connected?")
    }

    /// `typeText` sends the on-screen keyboard away, and iOS brings it back a second later: every
    /// button moves meanwhile, and a touch aimed before its return lands on the keyboard.
    func enter(_ text: String, in field: XCUIElement) {
        field.typeText(text)
        _ = keyboards.firstMatch.wait(for: \.isHittable, toEqual: true, timeout: 5)
    }
}

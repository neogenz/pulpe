import XCTest

@MainActor
final class FeedbackUITests: XCTestCase {
    private static let scenario = "UITEST_LANGUAGE_SETTINGS"
    private static let feedbackAreaLabels = [
        "Création de mon premier budget",
        "Clarté de l'interface",
        "Gestion du budget du mois",
        "Planification des prochains mois",
        "Clarté de l'accueil",
    ]
    private var app = XCUIApplication()

    func testFormRemainsAccessibleAtAccessibilityDynamicType() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-\(Self.scenario)", "-AppleLanguages", "(fr)"]
        app.launchEnvironment["UITEST_SCENARIO"] = Self.scenario
        app.launchEnvironment["UITEST_FEEDBACK"] = "1"
        app.launchEnvironment["UITEST_DYNAMIC_TYPE"] = "accessibility3"
        app.launch()

        let openFeedback = app.buttons["openFeedback"]
        scrollUntilHittable(openFeedback)
        XCTAssertTrue(openFeedback.isHittable)
        XCTAssertGreaterThanOrEqual(openFeedback.frame.width, 44)
        XCTAssertGreaterThanOrEqual(openFeedback.frame.height, 44)
        XCTAssertEqual(openFeedback.label, "Donner mon avis, Une impression en 30 secondes")
        openFeedback.tap()

        XCTAssertTrue(
            app.staticTexts["Comment ça se passe avec Pulpe ?"].waitForExistence(timeout: 10),
            app.debugDescription
        )
        for label in ["À améliorer", "Difficile", "Correct", "Bien", "Très bien"] {
            XCTAssertTrue(app.buttons[label].exists, "Missing accessible rating \(label)")
        }

        let details = app.buttons["feedbackDetailsToggle"]
        scrollUntilHittable(details)
        details.tap()
        for label in Self.feedbackAreaLabels {
            XCTAssertTrue(app.staticTexts[label].exists, "Missing concrete feedback area \(label)")
        }

        let submit = app.buttons["feedbackSubmit"]
        let comment = app.textFields["feedbackComment"]
        openKeyboard(on: comment)
        XCTAssertEqual(comment.label, "Commentaire facultatif")
        // Before typing: `typeText` hides the on-screen keyboard, as a hardware one does.
        app.staticTexts["Commentaire facultatif"].press(forDuration: 0.05, thenDragTo: submit)
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), app.debugDescription)
        openKeyboard(on: comment)
        comment.typeText("Clair 😀 et utile")
        XCTAssertEqual(comment.value as? String, "Clair 😀 et utile")

        scrollUntilHittable(submit)
        XCTAssertFalse(submit.isEnabled)

        try app.performAccessibilityAudit(for: [
            .dynamicType,
            .hitRegion,
            .sufficientElementDescription,
            .textClipped,
            .trait,
        ])
    }

    private func openKeyboard(on comment: XCUIElement) {
        for _ in 0..<4 {
            app.swipeUp()
        }
        XCTAssertTrue(comment.isHittable, app.debugDescription)
        comment.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.85)).tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 2), app.debugDescription)
    }

    private func scrollUntilHittable(_ element: XCUIElement) {
        for _ in 0..<8 where !element.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(element.isHittable, app.debugDescription)
    }
}

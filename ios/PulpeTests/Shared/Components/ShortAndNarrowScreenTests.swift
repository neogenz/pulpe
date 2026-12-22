@testable import Pulpe
import SwiftUI
import Testing

/// What the iPhone Duo's two screens and the 375pt iPhones ask of the layout.
@Suite("Short and narrow screens")
@MainActor
struct ShortAndNarrowScreenTests {
    private func size(_ view: some View, width: CGFloat) -> CGSize {
        UIHostingController(rootView: view.fixedSize(horizontal: false, vertical: true))
            .sizeThatFits(in: CGSize(width: width, height: 0))
    }

    // MARK: - « Suivi du budget »

    /// Folded iPhone Duo, 375, 393 and 402pt iPhones, minus the sheet's margins.
    @Test("The pointed balance never asks for more width than the screen gives", arguments: [350, 375, 393, 402])
    func pointedBalanceFitsTheScreen(screen: CGFloat) {
        let room = screen - 2 * DesignTokens.Spacing.xl
        let figures = RealizedBalanceFigures(
            metrics: .init(
                totalIncome: 9869.02, totalExpenses: 6234.98, totalSavings: 2220, available: 9869.02,
                endingBalance: 4434.04, remaining: 4434.04, rollover: 759.02
            ),
            realizedMetrics: .init(
                realizedIncome: 759.02, realizedExpenses: 0, realizedBalance: 1559.02,
                checkedItemsCount: 2, totalItemsCount: 23, checkedSavingsAmount: 0
            ),
            currency: .chf
        )
        // A text measures up to the next pixel.
        #expect(size(figures, width: room).width < room + 1)
    }

    @Test("The coming months fit the screen with amounts over 10'000", arguments: [350, 375, 393, 402])
    func forecastFitsTheScreen(screen: CGFloat) {
        let room = screen - 2 * DesignTokens.Spacing.xl
        #expect(size(ForecastSection(forecasts: forecasts, currency: .chf), width: room).width <= room)
    }

    private var forecasts: [MonthlyForecast] {
        [4434.04, 5743.06, 7052.08, 8361.10, 9670.12, 10979.14].enumerated().map { index, balance in
            MonthlyForecast(month: index + 1, year: 2027, availableBalance: balance)
        }
    }

    @Test("A shrunk amount keeps the height of the others, so every bar stands on one line")
    func forecastLabelsShareOneHeight() {
        let section = ForecastSection(forecasts: forecasts, currency: .chf)
        let heights = [3, 1].flatMap { inset in
            forecasts.map { size(section.valueLabel($0, isSelected: false), width: 48 - CGFloat(inset)).height }
        }
        #expect(Set(heights).count == 1)
    }

    @Test("The amount and its currency stay on one line, whichever month is read", arguments: [350, 375, 393, 402])
    func forecastFigureKeepsItsCurrency(screen: CGFloat) {
        let section = ForecastSection(forecasts: forecasts, currency: .chf)
        let room = screen - 2 * (DesignTokens.Spacing.xl + DesignTokens.Spacing.lg)
        let heights = forecasts.map { size(section.figure(selected: $0, lowest: forecasts[0]), width: room).height }
        let oneLine = size(Text(verbatim: "0").font(PulpeTypography.amountXL), width: room).height
        #expect(Set(heights).count == 1)
        #expect(heights[0] < 2 * oneLine)
    }

    // MARK: - Pinned button

    @Test("A pinned button that is not there paints nothing over the page")
    func absentPinnedButtonTakesNoRoom() {
        func height(shows isShown: Bool) -> CGFloat {
            let page = Color.clear.frame(height: 100)
                .pulpeStickyBottomCTA { if isShown { Color.clear.frame(height: 50) } }
            return size(page, width: 375).height
        }
        #expect(height(shows: false) == 100)
        #expect(height(shows: true) > 150)
    }

    // MARK: - « Une idée ? Un souci ? »

    @Test("Choosing a subject leaves the field below where it is", arguments: SuggestionCategory.allCases)
    func suggestionChipsKeepTheirHeight(category: SuggestionCategory) {
        func height(_ selection: SuggestionCategory?) -> CGFloat {
            let width = 393 - 2 * DesignTokens.Spacing.xl
            return size(SuggestionCategoryChips(selection: selection) { _ in }, width: width).height
        }
        #expect(height(category) == height(nil))
    }

    // MARK: - PIN

    private var pinEntry: PinEntryView {
        PinEntryView(firstName: "Camille", onSuccess: {}, onBiometric: {}, onForgotPin: {}, onLogout: {})
    }

    @Test("The PIN screen fits the open Duo, the folded one and every iPhone", arguments: [
        (PinDensity.snug, CGFloat(850), CGFloat(630)),
        (.snug, 380, 630),
        (.regular, 361, DesignTokens.Numpad.regularHeight),
    ])
    func pinEntryFits(density: PinDensity, width: CGFloat, height: CGFloat) {
        let needed = size(pinEntry.content(density).environment(\.pinDensity, density), width: width).height
        #expect(needed <= height)
    }

    @Test("Choosing a PIN fits the open Duo and the folded one", arguments: [
        (PinDensity.snug, CGFloat(850), CGFloat(630)),
        (.snug, 380, 630),
        (.regular, 361, DesignTokens.Numpad.regularHeight),
    ])
    func pinSetupFits(density: PinDensity, width: CGFloat, height: CGFloat) {
        let view = PinSetupView(onComplete: {}, onLogout: {})
        let needed = size(view.content(density).environment(\.pinDensity, density), width: width).height
        #expect(needed <= height)
    }

    /// An 812pt iPhone leaves it about 728pt.
    @Test("At sign-up, without « Se déconnecter », the regular keys fit an 812pt iPhone")
    func pinSetupFitsAtSignUp() {
        let view = PinSetupView(onComplete: {}, onLogout: nil)
        let height = view.regularHeight
        #expect(height < PinSetupView(onComplete: {}, onLogout: {}).regularHeight)
        #expect(size(view.content(.regular).environment(\.pinDensity, .regular), width: 375).height <= height)
        #expect(PinDensity(height: 728, regularHeight: height) == .regular)
    }

    @Test("Changing the PIN fits the height it asks for, and both screens of the Duo", arguments: [
        (PinDensity.regular, CGFloat(361), DesignTokens.Numpad.regularHeightWithoutLogout),
        (.snug, 380, 590),
        (.snug, 850, 590),
    ])
    func changePinFits(density: PinDensity, width: CGFloat, height: CGFloat) {
        let view = ChangePinView(onSuccess: {})
        for step in [ChangePinStep.enterOldPin, .enterNewPin] {
            let content = view.content(density, step: step).environment(\.pinDensity, density)
            #expect(size(content, width: width).height <= height, "\(step)")
        }
    }

    @Test("A new PIN after a recovery fits the height it asks for")
    func recoveryPinFits() {
        let view = PinRecoveryView(onComplete: {}, onCancel: {}, onSessionExpired: {})
        let step = view.pinStep(title: "Nouveau code PIN", subtitle: "4 chiffres", density: .regular)
        let margins = DesignTokens.Spacing.sm + DesignTokens.Spacing.lg
        #expect(size(step, width: 361).height + margins <= DesignTokens.Numpad.regularHeightWithoutLogout)
    }

    /// A 852pt iPhone leaves it about 640pt between the bar and the tabs.
    @Test("Changing the PIN keeps its regular keys on a usual iPhone")
    func changePinStaysRegularOnAUsualIPhone() {
        #expect(PinDensity(height: 640, regularHeight: DesignTokens.Numpad.regularHeightWithoutLogout) == .regular)
    }

    @Test("The height alone sizes the keys", arguments: [
        (CGFloat(630), PinDensity.snug), // iPhone Duo, open or folded
        (647, .snug), // 667pt iPhone
        (759, .regular), // 852pt iPhone
        (778, .regular), // 874pt iPhone
    ])
    func pinDensityFollowsTheHeight(height: CGFloat, density: PinDensity) {
        #expect(PinDensity(height: height, regularHeight: DesignTokens.Numpad.regularHeight) == density)
        #expect(density.keySize >= DesignTokens.TapTarget.minimum)
    }

    /// The error resized the keys while the next digit was typed.
    @Test("An error on two lines leaves the keys where they are")
    func errorKeepsTheDensity() throws {
        let source = try FeutreShellRulesTests.source("Features/Auth/Pin/Components/PinFittingLayout.swift")
        #expect(!source.contains("ViewThatFits"))
        #expect(source.contains("PinDensity(height: proxy.size.height"))
    }

    // MARK: - Login

    @Test("The login button joins the keyboard only when it would hide under it", arguments: [
        (CGFloat(430), CGFloat(218), false), // 402pt iPhone
        (235, 218, true), // folded Duo
        (268, 235, true), // open Duo, with an error
        (190, 420, false), // largest text: the field keeps the room
    ])
    func loginButtonStaysVisible(cardHeight: CGFloat, fieldsHeight: CGFloat, pins: Bool) {
        #expect(LoginView.pinsButton(cardHeight: cardHeight, fieldsHeight: fieldsHeight) == pins)
    }

    // MARK: - Two columns

    @Test("Every month of the grid shares the text size of the widest amount")
    func yearGridSharesOneScale() {
        let narrow = YearMonthGrid.amountScale(gridWidth: 280, columns: 4, widestAmount: 58)
        #expect(narrow < 1)
        // Large text: the shared size goes on shrinking, or the widest amount would shrink alone.
        #expect(YearMonthGrid.amountScale(gridWidth: 280, columns: 4, widestAmount: 88) < DesignTokens.TextScale.floor)
        #expect(YearMonthGrid.amountScale(gridWidth: 370, columns: 4, widestAmount: 58) == 1)
        #expect(YearMonthGrid.amountScale(gridWidth: 0, columns: 4, widestAmount: 0) == 1)
    }

    @Test("The month in progress keeps its ring alone when it is also the one picked")
    func currentMonthWearsNoFrame() {
        #expect(!YearMonthCell.showsSelectionFrame(isSelected: true, isCurrent: true))
        #expect(YearMonthCell.showsSelectionFrame(isSelected: true, isCurrent: false))
        #expect(!YearMonthCell.showsSelectionFrame(isSelected: false, isCurrent: false))
    }

    @Test("A goal tile in the narrow column tells all the months left to plan")
    func narrowGoalTileWrapsWhatIsLeftToPlan() {
        let line = GoalToPlanLine(text: "18 mois à planifier")
        #expect(size(line, width: 100).height > size(line, width: 300).height * 1.5)
    }

    @Test("Goals and models keep their title beside the page they open", arguments: [
        "Features/SavingsGoals/SavingsGoalsListView.swift", "Features/Templates/TemplateList/TemplateListView.swift",
    ])
    func sideListsKeepTheirTitle(path: String) throws {
        let source = try FeutreShellRulesTests.source(path)
        let titled = /var (goalList|templateList): some View \{\s+ScrollView \{\s+VStack\([^{]*\{\s+header\b/
        #expect(source.firstMatch(of: titled) != nil)
    }

    @Test("The pointing tip wears the app's green, not the system blue")
    func pointingTipIsGreen() throws {
        let source = try FeutreShellRulesTests.source("Features/Budgets/BudgetDetails/BudgetLineMixedRow.swift")
        #expect(source.contains(".tipImageStyle(Color.pulpePrimary)"))
    }
}

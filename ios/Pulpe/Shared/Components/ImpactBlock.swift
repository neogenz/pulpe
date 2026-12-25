import SwiftUI

/// What an action does to a figure, shown before the user validates (V2 `impact`), laid out
/// like the web's `movement-effect-block`: a grey trend icon before the title, then under it
/// the "before" figure in grey → the "after" figure in bold, and an optional note. Without
/// `before`, only the "after" figure is shown.
struct ImpactBlock: View {
    /// The block's mood: `.neutral` when the figure does not move, `.over` (ocre) when the
    /// action lowers it, `.ok` (green) when it raises it.
    enum Tone {
        case neutral, over, ok

        fileprivate var fill: Color {
            switch self {
            case .neutral: .sunk
            case .over: .overWash
            case .ok: .accentWash
            }
        }
    }

    let title: String
    let before: Decimal?
    let after: Decimal
    let currency: SupportedCurrency
    var note: String?
    var tone: Tone = .neutral
    /// `false` when nothing moves: the title and the note say it, no figure to repeat.
    var showsFigures = true
    /// `false` when the note carries no figure, so it stays readable under hidden amounts.
    var noteHasAmount = true
    /// Optional month context shown above the title (e.g. « Budget · novembre 2026 » for a cross-side transfer).
    var eyebrow: String?
    /// Explicit « hors budget » note when the primary account is separated; carries no amount so never blurred.
    var separatedNote: String?
    /// Says which part of the budget a transfer counts in (« Compté dans tes dépenses du mois »); carries no amount so never blurred.
    var countedAsNote: String?
    /// The accounts that move (PUL-389), under the figure; `pendingTitle` heads them while the
    /// movement is not checked.
    var accountLines: [AccountLine] = []
    var pendingTitle: String?
    /// The amount written inside `title`, blurred alone under hidden amounts while the words stay.
    var titleFigure: String?
    /// A word in place of the currency beside a lone figure (« 1'248.50 inchangé »).
    var afterCaption: String?
    /// `false` where the board writes the lone figure bare (a model's « Disponible de départ »).
    var showsCurrency = true
    @Environment(\.amountsHidden) private var amountsHidden
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// One account that moves, in its own currency. A debt says what is left to pay.
    struct AccountLine: Equatable, Identifiable {
        /// The account's id: two accounts may carry the same name.
        let id: String
        let name: String
        let direction: AssetDirection
        let currency: SupportedCurrency
        let before: Decimal
        let after: Decimal
        /// The entry that already holds a transfer (PUL-393): the line then shows no figure.
        let includedIn: Date?

        init(_ account: MovementEffect.Account) {
            id = account.accountId
            name = account.name
            direction = account.direction
            currency = account.currency
            before = account.before
            after = account.after
            includedIn = account.includedIn
        }

        /// « Revolut : déjà compris dans ta saisie du 11 novembre ».
        func includedText(
            now: Date = Date(), calendar: Calendar = .current, language: SupportedLocale = AppLocale.current
        ) -> String? {
            includedIn.map {
                let day = AssetHistoryLine.dayLabel($0, now: now, calendar: calendar, language: language)
                return AppLocale.string(
                    "\(name) : déjà compris dans ta saisie du \(day)", locale: AppLocale.uiLocale(for: language)
                )
            }
        }

        /// The name of the account, or « Reste dû sur X » for a debt, heading its row in the effect block.
        var title: String {
            direction == .owe ? AppLocale.string("Reste dû sur \(name)") : name
        }

        /// « −43 » / « +5'000 »: what the account gains or loses, decided at the cent; `nil` when it does not move.
        func deltaText(blockCurrency: SupportedCurrency) -> String? {
            let delta = (after - before).rounded(2)
            guard delta != 0 else { return nil }
            return (delta < 0 ? "\u{2212}" : "+") + text(delta.absoluteValue, blockCurrency: blockCurrency)
        }

        /// An account in another currency reads in its own, with its symbol.
        func text(_ value: Decimal, blockCurrency: SupportedCurrency) -> String {
            currency == blockCurrency ? value.asAmount(for: blockCurrency) : value.asCurrency(currency)
        }

        /// Below zero the figure takes the ocre ink; its minus sign comes with the formatter.
        static func isOverdrawn(_ value: Decimal) -> Bool { value < 0 }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            if let eyebrow {
                Text(eyebrow)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
            HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.sm) {
                if let trendSymbol {
                    Image(systemName: trendSymbol)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textSecondary)
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    titleView
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                    if showsFigures { figures }
                }
            }

            if let note {
                Text(note)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .sensitiveAmount(noteHasAmount)
            }

            if let separatedNote {
                Text(separatedNote)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .sensitiveAmount(false)
            }

            if let countedAsNote {
                Text(countedAsNote)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .sensitiveAmount(false)
            }

            if !accountLines.isEmpty { accountSection }
        }
        .padding(.horizontal, DesignTokens.Spacing.lg - DesignTokens.BorderWidth.thick)
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tone.fill, in: .rect(cornerRadius: DesignTokens.CornerRadius.inset))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilitySummary(amountsHidden: amountsHidden))
    }

    /// The words around the figure of the title, `nil` when the title carries none.
    var titleParts: TitleParts? {
        guard let titleFigure, let range = title.range(of: titleFigure) else { return nil }
        return TitleParts(
            lead: String(title[..<range.lowerBound]), figure: titleFigure, tail: String(title[range.upperBound...])
        )
    }

    struct TitleParts: Equatable {
        let lead: String
        let figure: String
        let tail: String
    }

    @ViewBuilder
    private var titleView: some View {
        if amountsHidden, let parts = titleParts {
            HStack(spacing: 0) {
                Text(verbatim: parts.lead)
                Text(verbatim: parts.figure).sensitiveAmount()
                Text(verbatim: parts.tail)
            }
        } else {
            Text(title)
        }
    }

    /// A title that states the move (« Ton disponible baisse de 600 ») reads like the web, with the
    /// figures small under it. A title that only names the figure (« Disponible de départ ») keeps the
    /// figure as the block's largest text.
    private var readsAsSentence: Bool { titleParts != nil }
    /// Regular against the bold "after", as on the web: a semibold "before" reads almost as heavy.
    static let smallBeforeFont = PulpeTypography.captionRegular
    var beforeFont: Font { readsAsSentence ? Self.smallBeforeFont : PulpeTypography.impactAmountRegular }
    var afterFont: Font { readsAsSentence ? PulpeTypography.metricLabelBold : PulpeTypography.impactAmount }

    /// « 4'000 → 3'400 » under the title: the old figure in grey, the new one in bold.
    private var figures: some View {
        HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.xs) {
            if let before {
                Text(before.asAmount(for: currency))
                    .font(beforeFont)
                    .foregroundStyle(Color.textSecondary)
                arrow("arrow.right")
            }
            Text(after.asAmount(for: currency))
                .font(afterFont)
                .foregroundStyle(Color.textPrimary)
            // A figure with no "before" stands alone: it names its currency (V2 « Nouveau mois »).
            if let afterCaption {
                Text(afterCaption)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            } else if before == nil, showsCurrency {
                Text(verbatim: currency.symbol)
                    .font(PulpeTypography.cellAmount())
                    .foregroundStyle(Color.textSecondary)
            }
        }
        .monospacedDigit()
        .minimumScaleFactor(DesignTokens.TextScale.floor)
        .lineLimit(1)
        .sensitiveAmount()
    }

    /// The web's trend icon: the way the figure goes when both ends are known, else the block's
    /// mood; `nil` for a block that states a figure without a move.
    var trendSymbol: String? {
        if let before {
            let delta = (after - before).rounded(2)
            return delta < 0 ? Self.trendDown : delta > 0 ? Self.trendUp : Self.trendFlat
        }
        return switch tone {
        case .over: Self.trendDown
        case .ok: Self.trendUp
        case .neutral: nil
        }
    }

    static let trendDown = "chart.line.downtrend.xyaxis"
    static let trendUp = "chart.line.uptrend.xyaxis"
    static let trendFlat = "chart.line.flattrend.xyaxis"

    private var accountSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            // The block sits on a tinted fill, where `FormRowDivider`'s lighter line disappears.
            Divider().overlay(Color.outline)
            if let pendingTitle {
                Text(pendingTitle)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
            if dynamicTypeSize.isAccessibilitySize {
                // Stacked at accessibility sizes, where label and figures side by side cut the digits.
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                    ForEach(accountLines) { line in
                        if let included = line.includedText() {
                            includedRow(included)
                        } else {
                            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                                nameColumn(line)
                                beforeFigure(line)
                                arrow("arrow.down")
                                afterFigure(line)
                            }
                        }
                    }
                }
            } else {
                // One grid for every row, so the old and new balances line up in columns.
                Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: DesignTokens.Spacing.xs,
                     verticalSpacing: DesignTokens.Spacing.sm) {
                    ForEach(accountLines) { line in
                        if let included = line.includedText() {
                            includedRow(included)
                        } else {
                            GridRow {
                                nameColumn(line).frame(maxWidth: .infinity, alignment: .leading)
                                beforeFigure(line).gridColumnAlignment(.trailing)
                                arrow("arrow.right")
                                afterFigure(line).gridColumnAlignment(.trailing)
                            }
                        }
                    }
                }
            }
        }
        .padding(.top, DesignTokens.Spacing.xs)
    }

    private func includedRow(_ text: String) -> some View {
        Text(text)
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func nameColumn(_ line: AccountLine) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            Text(line.title)
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(Color.textPrimary)
            if let delta = line.deltaText(blockCurrency: currency) {
                Text(delta)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .sensitiveAmount()
            }
        }
    }

    private func beforeFigure(_ line: AccountLine) -> some View {
        Text(figure(line.before, line))
            .font(Self.smallBeforeFont)
            .foregroundStyle(AccountLine.isOverdrawn(line.before) ? Color.financialOverBudget : Color.textSecondary)
            .sensitiveAmount()
    }

    private func afterFigure(_ line: AccountLine) -> some View {
        Text(figure(line.after, line))
            .font(PulpeTypography.metricLabelBold)
            .foregroundStyle(AccountLine.isOverdrawn(line.after) ? Color.financialOverBudget : Color.textPrimary)
            .sensitiveAmount()
    }

    private func arrow(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(PulpeTypography.metricMini)
            .foregroundStyle(Color.textSecondary)
            .accessibilityHidden(true)
    }

    private func figure(_ value: Decimal, _ line: AccountLine) -> String {
        line.text(value, blockCurrency: currency)
    }

    /// One reading: « Ton disponible ne bouge pas. Chantier Dupont, avant 20 000, après 19 920. »
    func accessibilitySummary(amountsHidden: Bool) -> String {
        var parts: [String] = []
        if let eyebrow { parts.append(eyebrow) }
        parts.append(spokenTitle(amountsHidden: amountsHidden))
        if showsFigures, !amountsHidden {
            if let before {
                parts.append(AppLocale.string("avant") + " " + before.asCurrency(currency))
            }
            parts.append(AppLocale.string("après") + " " + after.asCurrency(currency))
            if let afterCaption { parts.append(afterCaption) }
        }
        if let note, !(amountsHidden && noteHasAmount) { parts.append(note) }
        if let separatedNote { parts.append(separatedNote) }
        if let countedAsNote { parts.append(countedAsNote) }
        let head = parts.joined(separator: ", ")
        guard !accountLines.isEmpty else { return head }
        let lines = accountLines.map { line -> String in
            if let included = line.includedText() { return included }
            guard !amountsHidden else { return line.name }
            let before = AppLocale.string("avant") + " " + figure(line.before, line)
            let after = AppLocale.string("après") + " " + figure(line.after, line)
            return [line.name, before, after].joined(separator: ", ")
        }
        return ([head] + (pendingTitle.map { [$0] } ?? []) + lines).joined(separator: ". ") + "."
    }
}

extension ImpactBlock {
    /// The title with its figure said as « Montant masqué » while amounts are hidden.
    fileprivate func spokenTitle(amountsHidden: Bool) -> String {
        guard amountsHidden, let titleFigure else { return title }
        return title.replacingOccurrences(of: titleFigure, with: AppLocale.string("Montant masqué"))
    }
}

#Preview {
    VStack(spacing: DesignTokens.Spacing.lg) {
        ImpactBlock(
            title: "Ton disponible de novembre",
            before: 1248.50,
            after: 1108.50,
            currency: .chf
        )
        ImpactBlock(
            title: "Ton disponible de novembre",
            before: nil,
            after: 1108.50,
            currency: .chf,
            note: "Rien ne change"
        )
    }
    .padding()
    .background(Color.surface)
}

extension ImpactBlock {
    /// The block for a computed impact: its tone follows the move, and a figure that does not
    /// move is not repeated. `tone` pins the mood when the move is planned, not a surprise
    /// (setting money aside for a goal reads neutral, not as an overrun).
    init(
        title: String,
        impact: MovementImpact,
        currency: SupportedCurrency,
        tone pinned: Tone? = nil,
        note: String? = nil,
        noteHasAmount: Bool = true,
        eyebrow: String? = nil,
        separatedNote: String? = nil,
        countedAsNote: String? = nil
    ) {
        let computed: Tone = switch impact.tone {
        case .neutral: .neutral
        case .over: .over
        case .ok: .ok
        }
        let tone = pinned ?? computed
        self.init(
            title: title,
            before: impact.before,
            after: impact.after,
            currency: currency,
            note: note,
            tone: tone,
            showsFigures: impact.tone != .neutral,
            noteHasAmount: noteHasAmount,
            eyebrow: eyebrow,
            separatedNote: separatedNote,
            countedAsNote: countedAsNote,
            accountLines: impact.accounts.map(AccountLine.init),
            pendingTitle: impact.pendingTitle,
            titleFigure: impact.tone == .neutral ? nil : abs(impact.delta).asAmount(for: currency)
        )
    }
}

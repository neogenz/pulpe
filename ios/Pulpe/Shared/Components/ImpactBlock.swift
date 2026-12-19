import SwiftUI

/// What an action does to a figure, shown before the user validates (V2 `impact`):
/// a caption title, then the "before" figure struck through in `ink3` → the "after" figure,
/// and an optional note. Without `before`, only the "after" figure is shown.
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

        fileprivate var titleColor: Color {
            switch self {
            case .neutral: .textSecondary
            case .over: .financialOverBudget
            case .ok: .accentInk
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

        var label: String {
            direction == .owe ? AppLocale.string("Reste dû sur \(name) :") : AppLocale.string("\(name) :")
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
            titleView
                .font(PulpeTypography.metricLabel)
                .foregroundStyle(tone.titleColor)

            if showsFigures {
                HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.sm) {
                    if let before {
                        Text(before.asAmount(for: currency))
                            .strikethrough(true, color: Color.textTertiary)
                            .foregroundStyle(Color.textTertiary)
                        Image(systemName: "arrow.right")
                            .font(PulpeTypography.metricMini)
                            .foregroundStyle(Color.textSecondary)
                            .accessibilityHidden(true)
                    }
                    Text(after.asAmount(for: currency))
                        .foregroundStyle(Color.textPrimary)
                    // A figure with nothing struck before it stands alone: it names its currency (V2 « Nouveau mois »).
                    if let afterCaption {
                        Text(afterCaption)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                    } else if before == nil, showsCurrency {
                        Text(verbatim: currency.symbol)
                            .font(PulpeTypography.cellAmount)
                            .foregroundStyle(Color.textSecondary)
                    }
                }
                .font(PulpeTypography.impactAmount)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .lineLimit(1)
                .sensitiveAmount()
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

    private var accountSection: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
            if let pendingTitle {
                Text(pendingTitle)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
            ForEach(accountLines) { line in
                accountRow(line)
            }
        }
        .padding(.top, DesignTokens.Spacing.xs)
    }

    @ViewBuilder
    private func accountRow(_ line: AccountLine) -> some View {
        if let included = line.includedText() {
            Text(included)
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
        } else {
            accountRowLayout {
                Text(line.label)
                    .font(PulpeTypography.metricLabel)
                    .foregroundStyle(Color.textPrimary)
                accountFigureLayout {
                    Text(figure(line.before, line))
                        .foregroundStyle(
                            AccountLine.isOverdrawn(line.before) ? Color.financialOverBudget : Color.textTertiary
                        )
                    Image(systemName: dynamicTypeSize.isAccessibilitySize ? "arrow.down" : "arrow.right")
                        .font(PulpeTypography.metricMini)
                        .foregroundStyle(Color.textSecondary)
                        .accessibilityHidden(true)
                    Text(figure(line.after, line))
                        .foregroundStyle(
                            AccountLine.isOverdrawn(line.after) ? Color.financialOverBudget : Color.textPrimary
                        )
                }
                .font(PulpeTypography.metricLabel)
                .sensitiveAmount()
            }
        }
    }

    /// Stacked at accessibility sizes, where label and figures side by side cut the digits.
    private var accountRowLayout: AnyLayout {
        dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xxs))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.xs))
    }

    private var accountFigureLayout: AnyLayout {
        dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xxs))
            : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.xs))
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
        separatedNote: String? = nil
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
            accountLines: impact.accounts.map(AccountLine.init),
            pendingTitle: impact.pendingTitle,
            titleFigure: impact.tone == .neutral ? nil : abs(impact.delta).asAmount(for: currency)
        )
    }
}

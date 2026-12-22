import SwiftUI

/// What the « Compte » of a movement sends and starts on (PUL-378).
enum AccountLink {
    /// The default account as a start value: still offered (not archived, not separated).
    @MainActor
    static func start(defaultId: String?, store: AssetStore) -> String? {
        store.offeredDefaultAccountId(defaultId)
    }

    /// What a creation sends. Nothing until the field has shown, so with the flag off the body
    /// is the one from before the feature (CA2). Then always stated (`null` = « Aucun »), so the
    /// server's default never overrides a choice.
    static func onCreate(account: String?, didPrefill: Bool) -> String?? {
        didPrefill ? .some(account) : nil
    }

    /// A free movement states its account as above; an allocated one follows its prévision.
    static func onCreate(lineId: String?, account: String?, didPrefill: Bool) -> String?? {
        lineId == nil ? onCreate(account: account, didPrefill: didPrefill) : nil
    }

    /// What a movement PATCH sends: only a free movement whose account moved, so an untouched
    /// edit keeps it (CA26).
    static func onUpdate(lineId: String?, initial: String?, account: String?) -> String?? {
        lineId == nil ? assetLinkChange(initial: initial, current: account) : nil
    }

    /// Counterpart (`assetId`) sent on free movement creation: only for non-income with flag on.
    static func onCreateAsset(
        lineId: String?, kind: TransactionKind, asset: String?, flagEnabled: Bool
    ) -> String? {
        guard flagEnabled, lineId == nil, kind != .income else { return nil }
        return asset
    }

    /// Counterpart (`assetId`) PATCH on a free movement: editable (including on a linked income),
    /// omitted on allocated movements, savings-goal withdrawals, or when the flag is off. A change
    /// of nature always states the counterpart it keeps (`null` included), like `lineAssetChange`:
    /// the server clears a counterpart the PATCH does not mention when the nature changes.
    static func onUpdateAsset(
        lineId: String?,
        sourceSavingsGoalId: String?,
        from stored: (kind: TransactionKind, assetId: String?),
        to edited: (kind: TransactionKind, assetId: String?),
        flagEnabled: Bool
    ) -> String?? {
        guard flagEnabled, lineId == nil, sourceSavingsGoalId == nil else { return nil }
        if edited.kind != stored.kind { return .some(edited.assetId) }
        return assetLinkChange(initial: stored.assetId, current: edited.assetId)
    }
}

/// Form field that says which net-worth element a movement moves once pointed (PUL-378):
/// « Aucun », then what I have, what I owe, and the separated accounts the shared rule offers. Renders nothing when the `net_worth` flag is
/// off or no element is active, so callers place it unconditionally. `selection` is the element
/// id (`nil` = « Aucun »).
struct AccountPickerField: View {
    @Binding var selection: String?
    /// Custom title override; when `nil`, derived from `kind` if provided, else « Compte ».
    var title: String?
    /// Movement nature: sets directional copy (« Payé depuis » / « Pris sur » / « Reçu sur »).
    var kind: TransactionKind?
    /// The « Versée sur » / « Dette remboursée » / « Tiré de » element: never offered as « Compte ».
    var link: String?
    /// A Revenu's frozen origin: when it is one of my accounts, no separated « Compte » is offered (CA3).
    var counterpartId: String?
    /// Starts on the default account once the elements are loaded (creation only): `nil` never
    /// prefills. The sheet owns the flag, because the field leaves the screen and comes back
    /// (a prévision picked then dropped) and must not prefill over « Aucun » a second time.
    var didPrefill: Binding<Bool>?
    /// Alone in its own card, or a bare row for a `List`.
    var style: FormRowStyle = .standalone
    /// The « Compte par défaut » setting: never a separated account (CA5).
    var isDefaultAccountSetting = false
    /// The list the shared rules ask for, instead of the « Compte » one (« De », « Vers », the funding
    /// account of a new account: PUL-393).
    var request: AccountListRequest?
    /// The empty choice's name; `nil` leaves it out, so a choice is always made.
    var noneTitle: String? = AppLocale.string("Aucun")
    /// Shown, disabled, when the list is empty.
    var emptyTitle: String?

    @Environment(AssetStore.self) private var store
    @Environment(FeatureFlagsStore.self) private var featureFlags
    @Environment(UserSettingsStore.self) private var settings
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var choices: AccountChoices {
        store.accountChoices(
            request ?? (isDefaultAccountSetting
                ? .defaultAccount
                : .account(selectedId: selection, counterpartId: counterpartId, linkedId: link))
        )
    }

    private var selectedAsset: Asset? {
        guard let selection else { return nil }
        return store.netWorth?.assets.first { $0.id == selection }
    }

    /// Absent with the flag off, or with no element to choose from (CA2, CA28).
    static func isShown(flagEnabled: Bool, store: AssetStore) -> Bool {
        flagEnabled && !store.activeAssets.isEmpty
    }

    /// Directional field title for a movement's primary account (PUL-396).
    static func label(for kind: TransactionKind, language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        return switch kind {
        case .expense: AppLocale.string("Payé depuis", locale: locale)
        case .saving: AppLocale.string("Pris sur", locale: locale)
        case .income: AppLocale.string("Reçu sur", locale: locale)
        }
    }

    private var resolvedTitle: String {
        if let title { return title }
        if request == nil, !isDefaultAccountSetting, let kind {
            return Self.label(for: kind)
        }
        return AppLocale.string("Compte")
    }

    private var isShown: Bool {
        Self.isShown(flagEnabled: featureFlags.isNetWorthEnabled, store: store)
    }

    var body: some View {
        if featureFlags.isNetWorthEnabled {
            // A container that always renders: an empty Group never runs its `.task`.
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                if isShown {
                    if style == .standalone {
                        FormCard { field }
                    } else {
                        field
                    }
                }
            }
            .task {
                await store.loadIfNeeded()
                guard let didPrefill, !didPrefill.wrappedValue else { return }
                didPrefill.wrappedValue = true
                if selection == nil {
                    selection = AccountLink.start(defaultId: settings.defaultAccountId, store: store)
                }
            }
        }
    }

    /// The menu, or its disabled stand-in when nothing can be chosen and the caller says so.
    @ViewBuilder
    private var field: some View {
        if let emptyTitle, choices.isEmpty {
            label(value: emptyTitle, isPlaceholder: true)
                .accessibilityElement(children: .combine)
                .disabled(true)
        } else {
            menu
        }
    }

    private var menu: some View {
        let none = noneTitle ?? AppLocale.string("Choisir")
        return Menu {
            if let noneTitle {
                savingsGoalPickerButton(title: noneTitle, isSelected: selection == nil) { selection = nil }
            }
            AccountChoiceSections(choices: choices, selection: $selection)
        } label: {
            label(value: selectedAsset?.name ?? none, isPlaceholder: selectedAsset == nil)
        }
        .accessibilityLabel(resolvedTitle)
        .accessibilityValue(selectedAsset?.name ?? none)
    }

    /// In a card, the shared goal-picker row (stacked at accessibility sizes); in a `List`, the
    /// plain row of the other settings.
    @ViewBuilder
    private func label(value: String, isPlaceholder: Bool) -> some View {
        if style == .standalone, !dynamicTypeSize.isAccessibilitySize {
            savingsGoalMenuLabel(style: .row, title: resolvedTitle, value: value, isPlaceholder: isPlaceholder)
        } else if style == .standalone {
            savingsGoalFieldSurface(style: .row) { listRow(value: value) }
        } else {
            listRow(value: value)
        }
    }

    private func listRow(value: String) -> some View {
        HStack {
            // At accessibility sizes the account goes under the title: beside it, it was cut.
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                    rowTitle
                    Text(value).foregroundStyle(Color.onSurfaceVariant)
                }
                Spacer(minLength: DesignTokens.Spacing.sm)
            } else {
                rowTitle
                Spacer()
                Text(value).foregroundStyle(Color.onSurfaceVariant).lineLimit(1)
            }
            Image(systemName: "chevron.right")
                .font(PulpeTypography.caption)
                .foregroundStyle(Color.textTertiary)
        }
        // A Menu label centers wrapped lines by default: « Compte par défaut » wraps from XXL.
        .multilineTextAlignment(.leading)
        .contentShape(Rectangle())
    }

    private var rowTitle: some View {
        Text(resolvedTitle).font(PulpeTypography.listRowTitle).foregroundStyle(Color.textPrimary)
    }
}

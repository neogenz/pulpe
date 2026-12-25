import SwiftUI

struct NetWorthAssetActions {
    /// Pushes the element's detail (PUL-379).
    let open: () -> Void
    let edit: () -> Void
    let toggleArchive: () -> Void
    let delete: () -> Void
    /// Opens the default-account sheet (PUL-378, PUL-398): from « Utiliser par défaut… » or the badge.
    /// `nil` where the entry is not offered.
    var toggleDefault: (() -> Void)?
    /// « Noter un virement » (PUL-393). `nil` where the entry is not offered.
    var transfer: (() -> Void)?
}

/// What a row's ⋮ menu offers (PUL-379): « Modifier » stays there now that a tap opens the detail.
enum NetWorthRowMenuEntry: Equatable {
    case edit, transfer, toggleDefault, archive, unarchive, delete
}

extension Asset {
    /// An archived row is inert: it has no detail (CA15).
    var opensDetail: Bool { archivedAt == nil }

    func rowMenuEntries(offersDefault: Bool, offersTransfer: Bool = false) -> [NetWorthRowMenuEntry] {
        let isArchived = archivedAt != nil
        return (isArchived ? [] : [.edit])
            + (offersTransfer && !isArchived ? [.transfer] : [])
            + (offersDefault ? [.toggleDefault] : [])
            + [isArchived ? .unarchive : .archive, .delete]
    }
}

/// The default account as « Mon patrimoine » shows it (PUL-378): the badge, and the menu entry
/// that sets or unsets it. The setting itself lives in `UserSettingsStore`.
enum NetWorthDefaultAccount {
    /// An archived or separated element is never the default: archiving clears the setting, and a
    /// separated account can be separated from another device while still stored as the default.
    static func isDefault(_ asset: Asset, defaultId: String?) -> Bool {
        asset.archivedAt == nil && !asset.separatedFromBudget && asset.id == defaultId
    }

    /// A separated account is never the default (CA5): the shared function decides.
    static func offersMenuEntry(for asset: Asset, in assets: [Asset], flagEnabled: Bool) -> Bool {
        flagEnabled && AccountSides.isAccountOffered(assets, request: .defaultAccount, accountId: asset.id)
    }

    /// Only an account that is not the default has the entry: the badge takes the role off.
    static func menuOffersDefault(hasAction: Bool, isDefault: Bool) -> Bool { hasAction && !isDefault }

    /// Read before archiving, which clears the setting server-side: « Annuler » needs it to give the role back.
    static func wasDefault(_ asset: Asset, defaultId: String?) -> Bool { asset.id == defaultId }

    static var menuTitle: String { AppLocale.string("Utiliser par défaut…") }

    /// « Annuler » after archiving: unarchives, and gives the default role back (archiving cleared it
    /// server-side). Throws when the unarchiving fails; a refused role is left in `settings.error`.
    static func restoreArchived(
        _ asset: Asset, wasDefault: Bool, store: AssetStore, settings: UserSettingsStore
    ) async throws {
        try await store.setArchived(id: asset.id, false)
        if wasDefault {
            await settings.setDefaultAccount(asset.id)
        } else {
            await settings.forceRefresh()
        }
    }
}

/// One asset: name, value in its own currency (and, for a foreign one, the base-currency
/// counterpart computed by the API), then what moved since the last entry (else its age) and
/// its warnings.
struct NetWorthAssetRow: View {
    let asset: Asset
    let baseCurrency: SupportedCurrency
    /// Leads the meta line where the card is not the element's Type (« Découverts »).
    var categoryName: String?
    var actions: NetWorthAssetActions?
    /// The element new movements start on (PUL-378).
    var isDefault = false
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @ScaledMetric private var nameMinWidth = DesignTokens.ListRow.nameMinWidth

    var body: some View {
        HStack(alignment: .top, spacing: DesignTokens.Spacing.xs) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                if let actions, asset.opensDetail {
                    // The row, its badge and its menu are siblings: tapping the row opens the detail, the
                    // badge opens the default-account sheet, the menu holds the rest.
                    Button(action: actions.open) { content }
                        .contentShape(Rectangle())
                        .plainPressedButtonStyle()
                        .accessibilityHint(AppLocale.string("Ouvre le détail de \(asset.name)"))
                        .accessibilityIdentifier("netWorthRowOpen")
                        .overlayPreferenceValue(DefaultBadgeSlot.self) { slot in
                            if let slot, let toggle = actions.toggleDefault {
                                GeometryReader { proxy in
                                    let frame = proxy[slot]
                                    defaultBadgeButton(toggle)
                                        .frame(width: frame.width, height: frame.height)
                                        .offset(x: frame.minX, y: frame.minY)
                                }
                            }
                        }
                } else {
                    content
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let actions { menu(actions) }
        }
    }

    private var content: some View {
        // The caption runs under the whole row: beside the amount, it would wrap.
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            // Where the amount would break mid-number beside the name, it goes under it.
            Group {
                if dynamicTypeSize.isAccessibilitySize {
                    nameOverAmounts
                } else {
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .top, spacing: DesignTokens.Spacing.md) {
                            name.frame(idealWidth: nameMinWidth, maxWidth: .infinity, alignment: .leading)
                            amounts(alignment: .trailing).fixedSize()
                        }
                        nameOverAmounts
                    }
                }
            }
            // Without it, the amounts take the name's second line.
            .fixedSize(horizontal: false, vertical: true)
            Text(asset.metaLine(categoryName: categoryName))
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .sensitiveAmount(asset.movedSinceEntry != nil)
            if isDefault || !asset.badges.isEmpty {
                ChipFlowLayout(spacing: DesignTokens.Spacing.xs) {
                    if isDefault { defaultBadge }
                    ForEach(asset.badges, id: \.self) { badge(for: $0) }
                }
                .padding(.top, DesignTokens.Spacing.xs)
            }
        }
        // Stacked, nothing else fills the row: every row starts at the same edge.
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, DesignTokens.Spacing.md)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func badge(for badge: NetWorthBadge) -> some View {
        switch badge {
        case .overdraft: FactChip(label: AppLocale.string("Découvert"), tone: .over)
        case .excluded: FactChip(label: AppLocale.string("Hors total"))
        case .separated: SeparatedBadge()
        }
    }

    private var defaultChip: some View {
        FactChip(label: AppLocale.string("Par défaut"), tone: .accent).fixedSize()
    }

    @ViewBuilder
    private var defaultBadge: some View {
        if actions?.toggleDefault != nil, asset.opensDetail {
            // Keeps the badge's place in the row; the real button is laid over the open button.
            defaultChip
                .hidden()
                .accessibilityHidden(true)
                .anchorPreference(key: DefaultBadgeSlot.self, value: .bounds) { $0 }
        } else {
            defaultChip
        }
    }

    /// Drawn over the open button, on the slot the badges leave for it (a button never holds a button):
    /// it reopens the sheet in removal mode.
    private func defaultBadgeButton(_ toggle: @escaping () -> Void) -> some View {
        Button(action: toggle) { defaultChip }
            .padding(.vertical, DesignTokens.TapTarget.minimum / 2)
            .contentShape(Rectangle())
            .padding(.vertical, -DesignTokens.TapTarget.minimum / 2)
            .plainPressedButtonStyle()
            .accessibilityLabel(AppLocale.string("Compte par défaut, changer"))
            .accessibilityIdentifier("netWorthDefaultBadge")
    }

    private var nameOverAmounts: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            name
            amounts(alignment: .leading)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
        }
    }

    private var name: some View {
        Text(asset.name)
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textPrimary)
    }

    private func amounts(alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: DesignTokens.Spacing.xxs) {
            Text(asset.latestValue.asCurrency(asset.currency))
                .font(PulpeTypography.rowAmount)
                .foregroundStyle(Color.textPrimary)
            if asset.showsConversion(in: baseCurrency), let converted = asset.convertedValue {
                Text("≈ \(converted.asCurrency(baseCurrency))")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .monospacedDigit()
            }
        }
        .sensitiveAmount()
    }

    private func menu(_ actions: NetWorthAssetActions) -> some View {
        Menu {
            let entries = asset.rowMenuEntries(
                offersDefault: NetWorthDefaultAccount.menuOffersDefault(
                    hasAction: actions.toggleDefault != nil, isDefault: isDefault
                ),
                offersTransfer: actions.transfer != nil
            )
            ForEach(entries, id: \.self) { entry in
                menuButton(entry, actions)
            }
        } label: {
            NetWorthMenuLabel()
        }
        .pulpeMenuContent()
        .accessibilityLabel(AppLocale.string("Actions pour \(asset.name)"))
        .accessibilityIdentifier("netWorthRowMenu")
    }

    @ViewBuilder
    private func menuButton(_ entry: NetWorthRowMenuEntry, _ actions: NetWorthAssetActions) -> some View {
        switch entry {
        case .edit:
            Button(AppLocale.string("Modifier"), systemImage: "pencil", action: actions.edit)
        case .transfer:
            Button(AppLocale.string("Noter un virement"), systemImage: "arrow.left.arrow.right") {
                actions.transfer?()
            }
        case .toggleDefault:
            Button(NetWorthDefaultAccount.menuTitle, systemImage: "star") { actions.toggleDefault?() }
        case .archive:
            // The second Text of a menu button's label is its subtitle.
            Button(action: actions.toggleArchive) {
                Text("Archiver")
                Text("Ne compte plus dans ta fortune. Tu le retrouves dans Archives.")
                Image(systemName: "archivebox")
            }
        case .unarchive:
            Button(AppLocale.string("Désarchiver"), systemImage: "tray.and.arrow.up", action: actions.toggleArchive)
        case .delete:
            DeleteMenuButton(subtitle: "Disparaît avec tout son historique.", onDelete: actions.delete)
        }
    }
}

/// The ⋮ of a row or of a Type header.
struct NetWorthMenuLabel: View {
    var body: some View {
        Image(systemName: "ellipsis")
            .font(PulpeTypography.rowTitle)
            .foregroundStyle(Color.textSecondary)
            .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
    }
}

private struct DefaultBadgeSlot: PreferenceKey {
    static let defaultValue: Anchor<CGRect>? = nil

    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = value ?? nextValue()
    }
}

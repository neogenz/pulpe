import SwiftUI

/// Asks before deleting the account in `request`: a separated account whose movements come back to
/// the budget gets the announcement and « Archiver plutôt », any other the plain question.
struct AccountDeletionConfirmation: ViewModifier {
    @Binding var request: Asset?

    @Environment(AssetStore.self) private var store
    @Environment(ToastManager.self) private var toastManager
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @State private var pendingDelete: Asset?
    @State private var pendingAnnouncement: Announcement?

    private struct Announcement: Identifiable {
        let asset: Asset
        let impact: AssetBudgetImpact
        var id: String { asset.id }
    }

    func body(content: Content) -> some View {
        content
            .onChange(of: request) { _, asset in
                guard let asset else { return }
                request = nil
                ask(for: asset)
            }
            .sheet(item: $pendingAnnouncement) { announcementSheet($0) }
            .confirmationDialog(
                pendingDelete.map { AppLocale.string("Supprimer \($0.name) ?") } ?? "",
                isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                titleVisibility: .visible,
                presenting: pendingDelete
            ) { asset in
                Button(AppLocale.string("Supprimer"), role: .destructive) { delete(asset) }
            } message: { _ in
                // swiftlint:disable:next line_length
                Text("Tout son historique de valeurs est supprimé aussi. Archive-le plutôt pour le sortir des totaux en gardant l'historique.")
            }
    }

    private func ask(for asset: Asset) {
        guard asset.separatedFromBudget else {
            pendingDelete = asset
            return
        }
        Task {
            do {
                let impact = try await store.budgetImpact(id: asset.id, separatedFromBudget: false)
                if impact.announces {
                    pendingAnnouncement = Announcement(asset: asset, impact: impact)
                } else {
                    pendingDelete = asset
                }
            } catch {
                toastManager.show(DomainErrorLocalizer.localize(error), type: .error)
            }
        }
    }

    private func announcementSheet(_ announcement: Announcement) -> some View {
        let asset = announcement.asset
        let currency = userSettingsStore.currency
        return ImpactConfirmSheet(
            title: AppLocale.string("Supprimer \(asset.name) ?"),
            message: AssetBudgetImpactWording.deletionMessage(announcement.impact, currency: currency),
            currency: currency,
            isDestructive: true,
            primary: .init(title: AppLocale.string("Supprimer"), accessibilityIdentifier: "assetDeleteConfirm") {
                delete(asset)
            },
            secondary: AssetBudgetImpactWording.offersArchiving(asset)
                ? .init(title: AppLocale.string("Archiver plutôt"), accessibilityIdentifier: "assetDeleteArchive") {
                    run {
                        try await store.setArchived(id: asset.id, true)
                        await userSettingsStore.forceRefresh()
                    }
                }
                : nil
        )
    }

    private func delete(_ asset: Asset) {
        run {
            try await store.delete(id: asset.id)
            await userSettingsStore.forceRefresh()
        }
    }

    /// A failed write is told by a toast; the store has already refetched.
    private func run(_ operation: @escaping () async throws -> Void) {
        Task {
            do { try await operation() } catch {
                toastManager.show(DomainErrorLocalizer.localize(error), type: .error)
            }
        }
    }
}

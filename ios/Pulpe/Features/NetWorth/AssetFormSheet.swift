import SwiftUI

/// Adds an element to « Mon patrimoine », or edits one (`asset != nil`): its value, its name and
/// its Type, in one sheet. Direction and currency are frozen at creation.
struct AssetFormSheet: View {
    let asset: Asset?

    @Environment(AssetStore.self) private var store
    @Environment(FeatureFlagsStore.self) private var featureFlags
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var draft: AssetFormDraft
    @State private var amountText: String
    @State private var typedType = ""
    @State private var isTypingType = false
    @State private var errorMessage: String?
    @State private var pendingAnnouncement: Announcement?
    @State private var guideSource: SeparatedGuideSource?
    @State private var isCheckingImpact = false
    @AppStorage(SeparatedGuideGate.storageKey) private var hasSeenSeparatedGuide = false
    @FocusState private var focus: Field?

    /// What saving the side change will do to the budget, shown before anything is written.
    private struct Announcement: Identifiable {
        let id = UUID()
        let edit: AssetEdit
        let impact: AssetBudgetImpact
    }

    private enum Field: Hashable {
        case amount
        case name
        case type
    }

    init(asset: Asset?, currency: SupportedCurrency, assets: [Asset] = []) {
        self.asset = asset
        let draft = asset.map { AssetFormDraft(asset: $0, assets: assets) } ?? AssetFormDraft(currency: currency)
        _draft = State(initialValue: draft)
        _amountText = State(initialValue: asset == nil ? "" : draft.amount.map { "\($0)" } ?? "")
    }

    private var isEditing: Bool { asset != nil }

    private var title: String {
        if let asset { return AppLocale.string("Modifier \(asset.name)") }
        return AppLocale.string("Ajouter à mon patrimoine")
    }

    /// « À la banque » while the account holds separated money: what I type is the bank's figure.
    private var amountTitle: String {
        draft.holdsSeparatedMoney ? AppLocale.string("À la banque") : AppLocale.string("Valeur actuelle")
    }

    private var typeOptions: AssetFormDraft.TypeOptions {
        AssetFormDraft.typeOptions(
            direction: draft.direction,
            categories: store.categories,
            assets: store.netWorth?.assets ?? []
        )
    }

    var body: some View {
        SheetFormContainer(
            title: title,
            isLoading: false,
            focus: $focus,
            focusOrder: [.amount, .name]
        ) {
            HeroAmountField(
                amount: $draft.amount,
                amountText: $amountText,
                focus: $focus,
                field: .amount,
                hint: amountTitle,
                currency: draft.currency,
                caption: draft.holdsSeparatedMoney ? amountTitle : asset?.lastEntryCaption() ?? amountTitle
            )
            if draft.direction == .own { overdraftToggle }
            if let breakdown = draft.bankBreakdown {
                AssetBankBreakdownLines(breakdown: breakdown, currency: draft.currency)
            }
            nameField
            directionAndCurrency
            typeBlock
            if featureFlags.isNetWorthEnabled { countsInBudgetBlock }
            AssetCreationSourceField(
                draft: draft, selection: $draft.fundedFromAssetId, countsInBudgetAnswer: $draft.fundedFromBudget,
                isEditing: isEditing
            )
            AssetHoldingAccountField(draft: draft, selection: $draft.holdingAccountId)
            if let errorMessage {
                ErrorBanner(message: errorMessage) { self.errorMessage = nil }
            }
            saveButton
        }
        .sheet(item: $pendingAnnouncement) { announcement in
            announcementSheet(announcement)
        }
        .onAppear {
            if draft.category == nil { draft.category = typeOptions.defaultChoice }
        }
        // The Types and the overdraft follow the direction: a debt is never filed under « Comptes ».
        .onChange(of: draft.direction) {
            isTypingType = false
            typedType = ""
            draft.isOverdraft = false
            draft.category = typeOptions.defaultChoice
        }
    }

    // MARK: - Fields

    private var overdraftToggle: some View {
        FormCard {
            Toggle(isOn: $draft.isOverdraft) {
                Text("Solde négatif (découvert)")
                    .font(PulpeTypography.rowTitleRegular)
                    .foregroundStyle(Color.textPrimary)
            }
            .tint(Color.pulpePrimary)
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            .accessibilityIdentifier("assetFormOverdraft")
        }
    }

    private var defaultAccountWarning: String? {
        draft.defaultAccountWarning(original: asset, defaultId: userSettingsStore.defaultAccountId)
    }

    private func caption(_ text: String) -> some View {
        Text(text)
            .font(PulpeTypography.captionRegular)
            .foregroundStyle(Color.textSecondary)
            .padding(.horizontal, DesignTokens.Spacing.xs)
    }

    private var nameField: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            FormTextField(
                hint: AppLocale.string("Compte UBS, Leasing…"),
                text: $draft.name,
                label: AppLocale.string("Nom"),
                focusBinding: $focus,
                field: .name
            )
            .accessibilityIdentifier("assetFormName")
            if let nameError = draft.nameError {
                Text(nameError)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.financialOverBudget)
                    .padding(.leading, DesignTokens.Spacing.xs)
            }
        }
    }

    private var directionAndCurrency: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            SegmentedPicker(
                selection: $draft.direction,
                title: AppLocale.string("Sens"),
                options: [.own, .owe],
                disabledOptions: isEditing ? [draft.direction == .own ? .owe : .own] : []
            ) { direction in
                Text(direction == .own ? AppLocale.string("Ce que j'ai") : AppLocale.string("Ce que je dois"))
            }
            if isEditing {
                Text("Le sens et la devise restent ceux de la création.")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            } else {
                CurrencyAmountPicker(selectedCurrency: $draft.currency, isReadOnly: false)
            }
        }
    }

    private var typeBlock: some View {
        FormCard {
            typeRow
            if isTypingType {
                FormRowDivider()
                FormTextField(
                    hint: AppLocale.string("Nom du type"),
                    text: $typedType,
                    accessibilityLabel: AppLocale.string("Nom du type"),
                    focusBinding: $focus,
                    field: .type
                )
                .padding(.vertical, DesignTokens.Spacing.sm)
                .onChange(of: typedType) { _, name in
                    draft.category = AssetFormDraft.choice(forName: name, existing: store.categories)
                }
            }
        }
    }

    private var typeRow: some View {
        Menu {
            let options = typeOptions
            Section {
                ForEach(options.used) { category in
                    Button(category.name) { pick(.existing(id: category.id)) }
                }
            }
            Section {
                ForEach(options.suggestions, id: \.self) { name in
                    Button(name) { pick(.starter(name: name)) }
                }
            }
            Button(AppLocale.string("Autre type…")) {
                isTypingType = true
                draft.category = AssetFormDraft.choice(forName: typedType, existing: store.categories)
                focus = .type
            }
        } label: {
            // At accessibility sizes the chosen type goes under its title instead of breaking mid-word.
            let isStacked = dynamicTypeSize.isAccessibilitySize
            let layout = isStacked
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xs))
                : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.sm))
            HStack(spacing: DesignTokens.Spacing.sm) {
                layout {
                    Text("Type")
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textPrimary)
                    if !isStacked { Spacer(minLength: DesignTokens.Spacing.sm) }
                    Text(typeLabel)
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textSecondary)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                RowChevron()
            }
            .padding(.vertical, isStacked ? DesignTokens.Spacing.sm : DesignTokens.Spacing.none)
            .frame(minHeight: DesignTokens.ListRow.formRowHeight)
            .contentShape(Rectangle())
        }
        .accessibilityIdentifier("assetFormType")
    }

    private var saveButton: some View {
        Button {
            Task { await save() }
        } label: {
            isEditing ? Text("Enregistrer") : Text("Ajouter")
        }
        .disabled(!canSave)
        .primaryButtonStyle(isEnabled: canSave)
        .accessibilityIdentifier("assetFormSubmit")
    }

    // MARK: - Logic

    private var typeLabel: String {
        if isTypingType { return AppLocale.string("Autre type…") }
        switch draft.category {
        case .existing(let id): return store.categories.first { $0.id == id }?.name ?? AppLocale.string("Choisir")
        case .starter(let name): return name
        case nil: return AppLocale.string("Choisir")
        }
    }

    private func pick(_ choice: AssetCategoryChoice) {
        draft.category = choice
        isTypingType = false
        typedType = ""
    }

    private func saveEdit(_ edit: AssetEdit, of asset: Asset) async throws {
        let losesDefault = defaultAccountWarning != nil
        try await store.save(id: asset.id, edit)
        // The server cleared the default account when it separated it (CA5).
        if losesDefault { await userSettingsStore.forceRefresh() }
    }

    private func announcementSheet(_ announcement: Announcement) -> some View {
        let separated = announcement.edit.updates?.separatedFromBudget ?? true
        let name = asset?.name ?? ""
        return ImpactConfirmSheet(
            title: separated
                ? AppLocale.string("Séparer \(name) du budget ?")
                : AppLocale.string("Remettre \(name) dans le budget ?"),
            message: AssetBudgetImpactWording.message(
                announcement.impact,
                leaving: separated,
                currency: userSettingsStore.currency,
                defaultAccountName: defaultAccountWarning == nil ? nil : name
            ),
            currency: userSettingsStore.currency,
            primary: .init(title: AppLocale.string("Confirmer"), accessibilityIdentifier: "assetImpactConfirm") {
                Task { await confirm(announcement) }
            }
        )
    }

    private func confirm(_ announcement: Announcement) async {
        do {
            if let asset { try await saveEdit(announcement.edit, of: asset) }
            dismiss()
        } catch { errorMessage = DomainErrorLocalizer.localize(error) }
    }

    private func save() async {
        guard canSave, let category = draft.category else { return }
        errorMessage = nil
        do {
            switch draft.submission(original: asset) {
            case .close: break
            case .edit(let edit):
                guard let asset else { return }
                // A side change that moves movements is announced first; the sheet saves on confirm.
                if let announcement = try await announcement(for: edit, of: asset) {
                    focus = nil
                    pendingAnnouncement = announcement
                    return
                }
                try await saveEdit(edit, of: asset)
            case .create:
                let existingId = if case .existing(let id) = category { id } else { "" }
                let payload = draft.createPayload(
                    categoryId: existingId, accounts: store.netWorth?.assets ?? [], baseCurrency: baseCurrency
                )
                try await store.create(payload, category: category)
            }
            dismiss()
        } catch {
            errorMessage = DomainErrorLocalizer.localize(error)
        }
    }
}

// SwiftLint's `type_body_length` does not count an extension: the setting, its guide and the impact lookup live here.
extension AssetFormSheet {
    /// Saving waits for the impact lookup: a second tap would announce the same change twice.
    private var canSave: Bool {
        draft.isValid && !store.isSaving && !isCheckingImpact && !needsBudgetFundingAnswer
    }

    private var baseCurrency: SupportedCurrency { store.netWorth?.totals.baseCurrency ?? .chf }

    private var needsBudgetFundingAnswer: Bool {
        !isEditing && draft.needsBudgetFundingAnswer(accounts: store.netWorth?.assets ?? [], baseCurrency: baseCurrency)
    }

    private func announcement(for edit: AssetEdit, of asset: Asset) async throws -> Announcement? {
        guard let separated = edit.updates?.separatedFromBudget else { return nil }
        isCheckingImpact = true
        defer { isCheckingImpact = false }
        let impact = try await store.budgetImpact(id: asset.id, separatedFromBudget: separated)
        return impact.announces ? Announcement(edit: edit, impact: impact) : nil
    }

    /// « Compter dans mon budget du mois » (PUL-389): off, the movements of this account leave every
    /// budget total and only its own value moves. « Comment ça marche ? » opens the guide (PUL-394).
    private var countsInBudgetBlock: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            FormCard {
                Toggle(isOn: countsInBudgetBinding) {
                    Text("Compter dans mon budget du mois")
                        .font(PulpeTypography.rowTitleRegular)
                        .foregroundStyle(Color.textPrimary)
                }
                .tint(Color.pulpePrimary)
                .frame(minHeight: DesignTokens.ListRow.minHeight)
                .accessibilityIdentifier("assetFormCountsInBudget")
            }
            if !draft.countsInBudget {
                caption(AssetFormDraft.separatedHint)
            }
            if let warning = defaultAccountWarning { caption(warning) }
            Button { openGuide(.help) } label: {
                Text("Comment ça marche ?")
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.pulpePrimary)
                    .expandedTapArea()
            }
            .textLinkButtonStyle()
            .padding(.horizontal, DesignTokens.Spacing.xs)
            .frame(minHeight: DesignTokens.ListRow.minHeight)
            .accessibilityIdentifier("separatedGuideLink")
        }
        .sheet(item: $guideSource) { source in
            SeparatedGuideSheet(source: source, currency: userSettingsStore.currency) { guideSource = nil }
        }
    }

    /// Only a move of the toggle can open the guide by itself, never a starting value.
    private var countsInBudgetBinding: Binding<Bool> {
        Binding(
            get: { draft.countsInBudget },
            set: { isCounted in
                let amountBefore = draft.amount
                draft.countsInBudget = isCounted
                // The field edits its own text, set once at opening: give it the figure the setting just swapped in.
                if draft.amount != amountBefore { amountText = draft.amount.map { "\($0)" } ?? "" }
                if SeparatedGuideGate.opensByItself(hasSeen: hasSeenSeparatedGuide, isCounted: isCounted) {
                    openGuide(.auto)
                }
            }
        )
    }

    /// One sheet at a time: never over the announcement, nor while the guide is already up.
    private func openGuide(_ source: SeparatedGuideSource) {
        guard guideSource == nil, pendingAnnouncement == nil, !isCheckingImpact else { return }
        focus = nil
        hasSeenSeparatedGuide = true
        guideSource = source
    }
}

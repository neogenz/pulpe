import SwiftUI

/// One-time teaching screen shown once, right after a user finishes onboarding
/// (fresh `.pinSetup` path). Its single job is to hand the user a reason and a
/// habit to come back for — Pulpe's retention loop lives entirely in "pointer",
/// and a budget created but never re-opened is the core churn we're fighting.
///
/// It teaches three things and asks for nothing (no notification permission here —
/// that is primed later, only after the user's first real pointer):
///   1. the two gestures that keep the budget true: add what you spend, tick what has passed
///   2. the passive surface — pin the Lock Screen widget
///
/// Shown by `PostOnboardingHandoffHost` over the tabs, so it never touches the
/// auth / PIN / session-resume state machine.
struct PostOnboardingHandoffView: View {
    let onContinue: () -> Void

    @State private var showWidgetHelp = false
    @State private var hasOpenedWidgetHelp = false

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                        Text("Une dernière chose")
                            .font(PulpeTypography.brandTitle)
                            .foregroundStyle(Color.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        Text(highlighting: AppLocale.attributed("Ton budget reste juste avec **deux gestes**."))
                            .font(PulpeTypography.callout)
                            .foregroundStyle(Color.textSecondary)
                            .textRenderer(
                                TextHighlightRenderer(fontName: UIFont.preferredFont(forTextStyle: .callout).fontName)
                            )
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.bottom, DesignTokens.Spacing.xxl)

                    tip(
                        title: AppLocale.string("Ajoute ce que tu dépenses"),
                        message: AppLocale.string("Le + vert, sur chaque écran.")
                    ) {
                        Image(systemName: "plus")
                            .font(PulpeTypography.title3)
                            .foregroundStyle(Color.textOnPrimary)
                            .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                            .background(Color.pulpePrimary, in: Circle())
                    }
                    Divider().overlay(Color.outlineVariant)
                    tip(
                        title: AppLocale.string("Pointe ce qui est passé"),
                        message: AppLocale.string("Touche le rond quand c'est sur ton compte.")
                    ) {
                        HandTick()
                            .handMarkStroke()
                            .frame(
                                width: DesignTokens.HandMarks.tickLessonSize,
                                height: DesignTokens.HandMarks.tickLessonSize
                            )
                            .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                    }
                    Divider().overlay(Color.outlineVariant)
                    tip(
                        title: AppLocale.string("Garde-le sous les yeux"),
                        message: AppLocale.string("Ton disponible sur l'écran verrouillé.")
                    ) {
                        Image(systemName: "rectangle.portrait.topthird.inset.filled")
                            .font(PulpeTypography.labelLarge)
                            .foregroundStyle(Color.textSecondary)
                            .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                            .background(Color.sunk, in: Circle())
                    } link: {
                        Button("Voir les widgets") {
                            showWidgetHelp = true
                            hasOpenedWidgetHelp = true
                        }
                        .font(PulpeTypography.labelLarge)
                        .foregroundStyle(Color.pulpePrimary)
                        .textLinkButtonStyle()
                        .frame(minHeight: DesignTokens.TapTarget.minimum)
                    }
                }
            }
            .scrollBounceBehavior(.basedOnSize)

            Button {
                AnalyticsService.captureOnboardingHandoffCompleted(widgetHelpOpened: hasOpenedWidgetHelp)
                onContinue()
            } label: {
                Text("C'est parti")
            }
            .primaryButtonStyle(isEnabled: true)
            .padding(.top, DesignTokens.Spacing.md)
            .accessibilityHint("Ferme cet écran et ouvre ton mois en cours")
        }
        .padding(.horizontal, DesignTokens.Spacing.xxl)
        .padding(.top, DesignTokens.Spacing.xxxl)
        .padding(.bottom, DesignTokens.Spacing.md)
        .frame(maxWidth: DesignTokens.Entry.columnMaxWidth, maxHeight: .infinity, alignment: .leading)
        .frame(maxWidth: .infinity)
        .background(Color.appBackground.ignoresSafeArea())
        .sheet(isPresented: $showWidgetHelp) { WidgetInstructionsSheet() }
    }

    /// One habit: its mark, what to do and where (V2 `ob-tip`), the rows split by a rule, no card.
    private func tip<Icon: View, Link: View>(
        title: String,
        message: String,
        @ViewBuilder icon: () -> Icon,
        @ViewBuilder link: () -> Link = { EmptyView() }
    ) -> some View {
        HStack(alignment: .top, spacing: DesignTokens.Spacing.lg) {
            icon().accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    Text(title)
                        .font(PulpeTypography.cardTitle)
                        .foregroundStyle(Color.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(message)
                        .font(PulpeTypography.subheadline)
                        .foregroundStyle(Color.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
                link()
            }
        }
        .padding(.vertical, DesignTokens.Spacing.xl)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The tabs with the handoff over them, once, for a user who JUST finished onboarding and
/// hasn't seen it. Over the tabs rather than in a cover: a cover slid up over the home,
/// while this follows the paper loader without a frame of the home showing.
struct PostOnboardingHandoffHost<Content: View>: View {
    @Environment(AppState.self) private var appState
    @ViewBuilder let content: () -> Content

    private let flags = PostOnboardingFlagsStore()

    private var showsHandoff: Bool {
        appState.justCompletedOnboarding && !flags.hasSeenPostOnboardingHandoff
    }

    var body: some View {
        ZStack {
            content()
                .accessibilityHidden(showsHandoff)
            if showsHandoff {
                PostOnboardingHandoffView {
                    flags.setHasSeenPostOnboardingHandoff()
                    withAnimation(DesignTokens.Animation.smoothEaseInOut) {
                        appState.justCompletedOnboarding = false
                    }
                }
                .suppressesTips()
                .transition(.opacity)
                // A view leaving a ZStack drops under its siblings unless it keeps its rank:
                // without it the fade-out runs hidden behind the tabs, a hard cut on screen.
                .zIndex(1)
            }
        }
    }
}

/// How to pin the lock-screen widget: iOS has no API to open the gallery, so the sheet says where to press.
private struct WidgetInstructionsSheet: View {
    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            Text("Ajouter le widget")
                .font(PulpeTypography.statusTitle)
                .accessibilityAddTraits(.isHeader)
            ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.md) {
                    Text("\(index + 1)")
                        .font(PulpeTypography.metricLabelBold)
                        .foregroundStyle(Color.accentInk)
                        .frame(width: DesignTokens.IconSize.compact, height: DesignTokens.IconSize.compact)
                        .background(Color.accentWash, in: Circle())
                    Text(step)
                        .font(PulpeTypography.onboardingSubtitle)
                        .foregroundStyle(Color.textPrimary)
                }
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DesignTokens.Spacing.xxl)
        .intrinsicSheetPresentation()
    }

    private var steps: [String] {
        [
            AppLocale.string("Verrouille ton iPhone, puis appuie longuement sur l'écran."),
            AppLocale.string("Touche Personnaliser, puis l'espace sous l'heure."),
            AppLocale.string("Choisis Pulpe dans la liste des widgets.")
        ]
    }
}

#Preview {
    PostOnboardingHandoffView(onContinue: {})
}

/// Bridges the preview's CTA and the handoff while the first budget is created, on the same
/// paper as both, so the end of the flow doesn't flash another surface for seconds.
struct BudgetCreationLoadingView: View {
    var body: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            ProgressView()
                .tint(Color.textSecondary)
                .controlSize(.large)
            Text("Je prépare ton budget…")
                .font(PulpeTypography.onboardingSubtitle)
                .foregroundStyle(Color.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.appBackground.ignoresSafeArea())
        .accessibilityElement(children: .combine)
    }
}

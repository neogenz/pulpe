# Audit PUL-401 — détail des constats

Audit du 12 décembre 2026, `origin/main` `037a616b0`. Chaque constat porte l'identifiant de sa zone, sa gravité après vérification, l'observation dans l'app, la preuve, l'emplacement dans le code, la correction proposée (corrigée par le vérificateur quand il l'a ajustée) et son verdict. Textes techniques en anglais, tels que relevés par les agents.

Les captures (425 fichiers, 49 Mo) ne sont pas versionnées : elles sont dans `.pul-401-captures/` à la racine du worktree `pulpe-worktrees/pul-401-polish-ui-web` (exclu de git), un dossier par zone ; les chemins de preuve ci-dessous y renvoient.

Gravité : P0 bloquant, P1 majeur (incohérence très visible, échec WCAG AA, cassé sur mobile), P2 mineur visible, P3 finition. Effort : S moins d'une heure, M une demi-journée, L un jour ou plus.


## Phase 1 — Correctifs fonctionnels relevés pendant l'audit


### 1.1

#### ENTRY-1 · P0 · Desktop entry pages cannot scroll: signup and PIN-setup CTAs end up off-screen on laptop heights

- **Écrans** : /signup, /setup-vault-code, /recover-vault-code, /welcome, /maintenance (desktop)
- **Observé** : At 1440x900 the signup card ends at y=984 and the mouse wheel does nothing (scrollY stays 0). html and body compute overflow:hidden, and .pulpe-entry-shell just grows to 1056px. At 1366x768 the 'Créer mon compte' button, the legal text and 'Se connecter' sit below the fold and cannot be reached with mouse or trackpad (only Enter submits). setup-vault-code (card to ~894px), recover-vault-code (858px) and welcome (820px at 768h: language selector cut off) have the same problem.
- **Preuve** : .pul-401-captures/entry/d1366-signup.png; .pul-401-captures/entry/d-light-signup.png; .pul-401-captures/entry/d-light-signup-scrolled.png; .pul-401-captures/entry/d-light-after-signup.png; dev-browser eval: {card:[32,984], seH:1056, seClient:900, html:'hidden', body:'hidden'}, wheel deltaY 600 -> scrollY 0
- **Code** : `frontend/projects/webapp/src/styles.scss:48-73 (html/body overflow hidden on desktop)`, `frontend/projects/webapp/src/styles.scss:142-157 (.pulpe-entry-shell min-height:100vh, no scroll owner)`, `frontend/projects/webapp/src/app/layout/auth-layout.ts:10`, `frontend/projects/webapp/src/app/feature/maintenance/maintenance-page.ts:17`, `frontend/projects/webapp/src/app/pattern/force-update/force-update-gate.ts:21`
- **Actuel** : Desktop gives scroll ownership to mat-sidenav-content (main layout). The entry shell has no layout of that kind, so nothing scrolls once the card is taller than the viewport.
- **Correction** : Make the entry shell its own scroll owner on desktop, with the same media query the html rule uses: `.pulpe-entry-shell { @media (min-width:600px) and (orientation:portrait), (min-width:960px) and (orientation:landscape) { height:100dvh; overflow-y:auto; } justify-content: safe center; }`. The legal pages already use this pattern (:host height:100dvh; overflow-y:auto). `safe center` stops the top of a tall card from being clipped. Mobile keeps body scroll unchanged.
- **Règle** : DESIGN.md Responsive Ownership Rule (breakpoint and scroll owner switch together) and Entry Centering Rule; craft-floor States/Coverage
- **Effort** : S · **Vérification** : confirmed, Re-checked at 1366x768: html and body compute overflow hidden, .pulpe-entry-shell has scrollHeight = clientHeight = 1012 with overflow visible, the card ends at y=940, 'Create my account' ends at y=798 and 'Sign in' at y=906. A 600px wheel scroll leaves scrollY, scrollingElement.scrollTop and shell.scrollTop all at 0. Desktop and laptop users cannot reach the signup CTA with the mouse. The legal pages already use the proposed pattern (100dvh with overflow-y auto), and the fix keeps the Responsive Ownership Rule's media query.


### 1.2

#### TEMPLATESGOALS-1 · P1 · Create-template page navigates to non-existent /app/... routes: after Créer, back arrow and Annuler the user lands on the dashboard

- **Écrans** : /budget-templates/create (both)
- **Observé** : In the demo profile, filling the name and pressing Créer showed the snackbar 'Ton modèle est prêt' but the URL became /dashboard instead of the new template. Pressing the back arrow on /budget-templates/create also went to /dashboard. The user loses context right after creating something.
- **Preuve** : .pul-401-captures/templates-goals/demo-template-after-create.png; dev-browser run: after Créer -> page.url() = http://localhost:4401/dashboard; after back-button -> http://localhost:4401/dashboard
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:19-22`, `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:134-136`, `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:146`, `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:155-156`, `frontend/projects/webapp/src/app/app.routes.ts:128,174`
- **Actuel** : A local const ROUTES = { BUDGET_TEMPLATES: '/app/budget-templates', TEMPLATE_DETAILS: id => `/app/budget-templates/details/${id}` }. app.routes.ts has no 'app' segment, so the '**' wildcard sends the user to the dashboard.
- **Correction** : Delete the local ROUTES constant and use the shared ROUTES from @core/routing (as savings-goal-card.ts does): router.navigate(['/', ROUTES.BUDGET_TEMPLATES, 'details', id]) after creating, and ['/', ROUTES.BUDGET_TEMPLATES] for back and cancel. Add a spec asserting the navigate target.
- **Règle** : Scroll Continuity / state continuity: an action lands on its result. Not polish strictly, but it breaks the create flow in this zone.
- **Effort** : S · **Vérification** : confirmed, create-template-page.ts:19-22 has a local ROUTES with '/app/budget-templates...'. The app routes have no 'app' segment, and the '**' wildcard redirects to WELCOME and then the dashboard. Used after create (:134-146) and in navigateBack (:155-156). This is a real navigation bug.


### 1.3

#### TEMPLATESGOALS-2 · P1 · Template detail error state is a saturated red panel with 2.6:1 body text and an invisible retry button

- **Écrans** : /budget-templates/details/:id (load error) (both)
- **Observé** : Opening an unknown template id shows a full-width #BA1A1A block. The message uses on-surface #181D17 (measured contrast 2.65:1). The outlined 'Réessayer' has a primary-green label on red (1.0:1, unreadable). There is no back action. The equivalent goal page shows a calm StateCard with a title, message and outlined retry.
- **Preuve** : .pul-401-captures/templates-goals/template-detail-error-desktop.png; .pul-401-captures/templates-goals/goal-detail-notfound-desktop.png; computed: bg rgb(186,26,26), text rgb(24,29,23); contrast 2.65:1, green label 1.00:1
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:64-84`
- **Actuel** : <div class="... bg-error rounded-xl p-6" role="alert"> with a mat-icon, a p.text-body-large and a matButton="outlined" retry, no text-on-error.
- **Correction** : Replace the block with <pulpe-state-card variant="error" [title]=... [message]=loadingError [actionLabel]=retryLabel (action)="templateDetailsStore.reloadTemplateDetails()" /> (ui/state-card, same as savings-goal-detail-page.ts:150-156). Keep the header back button rendered in the error branch.
- **Règle** : WCAG AA 1.4.3; Rare Red Rule (red only for a global deficit or a real error, and then error-container, never a solid bath); DESIGN.md 'Don't recreate an empty/error state already in app/ui'.
- **Effort** : S · **Vérification** : confirmed, template-detail.ts:64-84 is a bg-error block with no text-on-error. The screenshot shows dark text on #BA1A1A and an unreadable green outlined 'Réessayer'. StateCard supports variant, title, message, actionLabel and (action), as savings-goal-detail-page.ts:150-156 shows.


### 1.4

#### budget-1 · P1 · La tuile du mois en déficit affiche « DISPONIBLE 5'825 CHF » en rouge, sans signe

- **Écrans** : /budget liste annuelle (both)
- **Observé** : Décembre 2026 (seed) est en déficit de 5'824.98 CHF sur le détail (« Déficit ce mois »), mais sa tuile affiche le libellé DISPONIBLE et 5'825 CHF sans signe moins. Seules la couleur rouge, le point et l'anneau disent le déficit. L'aria-label annonce aussi « 5'825 CHF disponible ».
- **Preuve** : .pul-401-captures/budget/list-desktop-light.png; .pul-401-captures/budget/list-mobile-light-scrolled.png; .pul-401-captures/budget/details-desktop-light.png
- **Code** : `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:228`, `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:96-98`, `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:190-192`
- **Actuel** : #formatAmount fait Math.abs(value) avec 0 décimale; le libellé labels().available est fixe; l'aria-label reprend le montant absolu + « disponible ».
- **Correction** : Quand status === 'negative': libellé « Déficit » (clé i18n dédiée, comme le hero) et signe moins visible, même vocabulaire dans l'aria-label. Formateur à maximumFractionDigits 2 quand la valeur arrondie donnerait 0 (règle Stable Amount). Ajouter tabular-nums sur le montant.
- **Règle** : DESIGN.md Stable Amount Rule + Chips and Financial Pills (une couleur financière est toujours doublée d'un libellé); WCAG 1.4.1 Use of Color
- **Effort** : S · **Vérification** : confirmed, month-tile.ts:96-98 fixed labels().available, :228 Math.abs, :190-192 aria-label. In the running app the aria-label reads "December 2026, 5'825 CHF available" and the screenshot shows DISPONIBLE 5'825 in red with no sign. Only colour shows the deficit, which breaks DESIGN 'une couleur financière est toujours doublée d'un libellé'.


### 1.5

#### budget-2 · P1 · Les mois passés à opacity-60 font tomber le contraste sous AA

- **Écrans** : /budget liste annuelle (both)
- **Observé** : Tous les mois avant le mois courant sont à 60 % d'opacité. Mesuré sur Mars 2026 en clair: montant #006E25 mélangé à environ 2.8:1 (gros texte, il faut 3:1), libellé DISPONIBLE et nom du mois environ 2.0:1 (il faut 4.5:1). Onze tuiles sur douze sont concernées en décembre.
- **Preuve** : .pul-401-captures/budget/list-desktop-light.png; .pul-401-captures/budget/list-desktop-dark.png
- **Code** : `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:202`
- **Actuel** : hostClasses: 'opacity-60': vm.isPast sur tout l'hôte, texte compris.
- **Correction** : Ne plus baisser l'opacité. Marquer le passé par le ton: fond bg-surface-container-low, bordure border-outline-variant/30, point de statut et montant gardés à pleine couleur, ou montant en text-on-surface-variant. Le mois courant reste distingué par son badge et son anneau.
- **Règle** : craft-floor Contrast (corps ≥4.5:1, grand texte ≥3:1); DESIGN.md Tonal-First Rule
- **Effort** : S · **Vérification** : confirmed, hostClasses 'opacity-60': vm.isPast is real (computed opacity 0.6 on the 11 past tiles). Recomputed from the live colours (label rgb(63,73,62), amount rgb(0,110,37), page rgb(246,251,241), tile primary-container/20): label about 3.0:1 (claimed 2.0) and amount about 2.7:1. Both still fail: 4.5:1 for small text, 3:1 for large text. The tiles stay clickable, so the WCAG inactive-component exemption does not apply. Nothing in DESIGN.md or Choices.md documents the fade.


### 1.6

#### budget-3 · P1 · Sur mobile, le titre du mois est tronqué (« Décembre ... ») et décentré

- **Écrans** : /budget/:id détail (mobile)
- **Observé** : À 390px, le h1 en text-display-small avec truncate affiche « Décembre ... ». Les chevrons ne sont pas symétriques (x≈36 et x≈305): un espaceur fixe de 40px s'ajoute à droite quand le menu du mois est absent, ce qui pousse le titre vers la gauche.
- **Preuve** : .pul-401-captures/budget/details-mobile-0.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:47-51`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:113`
- **Actuel** : <h1 class="text-display-small sm:text-display-medium truncate capitalize"> + <span class="size-10 shrink-0"> en placeholder du menu.
- **Correction** : Sur mobile: text-headline-medium (Manrope 700, rôle Headline de DESIGN.md), text-balance et pas de truncate. Sortir l'espaceur et le menu du flux qui centre (grille 3 colonnes 1fr auto 1fr, ou menu en position absolue) pour que le titre reste centré entre les chevrons.
- **Règle** : DESIGN.md Typography Hierarchy (Headline = titres de page); make-interfaces-feel-better Text Wrapping
- **Effort** : S · **Vérification** : confirmed, budget-details-page.html:47-51 has h1 text-display-small truncate. The size-10 spacer at :113 sits after the next chevron only, which pushes the title off centre. The screenshot shows 'Décembre ...' with chevrons at about 36 and 305px. Most French month names plus the year overflow at 390px. The breadcrumb still shows the full date, but the page title looks broken on every long month.


## Phase 2 — Fondations du design system


### 2.1

#### SHELL-SYSTEM-3 · P2 · M3 type scale left at weight 400, so headings are patched by hand and drift (page titles, dialog titles, catalogue)

- **Écrans** : Every page title, 40 dialogs (About dialog seen), /design-system Typography Scale (both)
- **Observé** : The computed tokens give display-large, headline-large, headline-small and title-large in Manrope at weight 400. The Typography Scale section of the catalogue renders every headline thin, while real pages show 700. Dialog titles use text-headline-small (14 dialogs), so 'À propos' renders in Manrope 400, but DESIGN says Title is Manrope 600 for dialogs. The page title class string 'text-headline-medium md:text-display-small font-bold truncate min-w-0 shrink' is copied into 6 pages. Budget details uses a different one (text-display-small sm:text-display-medium, no bold) and the design-system page a third one (text-headline-large font-bold plus an icon). 49 text-headline/display usages need font-bold or font-semibold patches.
- **Preuve** : .pul-401-captures/shell-system/d-ds-grid.png; .pul-401-captures/shell-system/m-about.png; getComputedStyle(:root): --mat-sys-headline-large-weight=400, --mat-sys-title-large-weight=400
- **Code** : `frontend/projects/webapp/src/styles.scss:24-37`, `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:123`, `frontend/projects/webapp/src/app/feature/budget/budget-list/budget-list-page.ts:64`, `frontend/projects/webapp/src/app/feature/budget-templates/list/template-list-page.ts:40`, `frontend/projects/webapp/src/app/feature/savings-goals/list/savings-goals-list-page.ts:32`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:66`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:80`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:48`, `frontend/projects/webapp/src/app/feature/design-system/design-system-page.ts:31`
- **Actuel** : mat.theme typography only sets plain-family and brand-family, so the M3 default weights of 400 stay, and every feature re-adds weight with Tailwind font-bold.
- **Correction** : As proposed: mat.theme-overrides with display 800, headline 700, title-large 600, plus one page-title @utility used by every page h1. Also add subhead-weight: 600 to the existing html mat.dialog-overrides in _dialogs.scss so dialog titles follow the Title role. Before removing the font-bold patches, grep for text-headline-small and text-display-* used for amounts or body copy, where a heavier global weight would be unwanted.
- **Règle** : DESIGN.md Typography hierarchy (Display 800, Headline 700, Title 600) and the Two-Family Rule. impeccable polish: same-role typography stays consistent.
- **Effort** : M · **Vérification** : adjusted, Confirmed: mat.theme sets only the plain and brand families (styles.scss:24-37), so the M3 default weights of 400 remain. Only Manrope 500-800 are loaded, so these titles actually render at 500, still below DESIGN's 700/600. The Tailwind text-headline-* and text-display-* utilities read --mat-sys-*-weight, so theme-overrides would carry through to them. Material 22's theme-overrides accepts typescale keys. Six list pages carry near-identical h1 class strings; budget details (no bold) and the design-system page differ. This finding also covers dashboard-7: the tour title and the sheet title read title-large-weight, and the dialog subhead reads headline-small-weight. Setting headline-small to 700 would make dialog titles 700, while DESIGN gives dialogs the Title role at 600.

#### NETWORTH-SETTINGS-6 · P2 · Section and dialog titles fall back to Manrope 400 instead of the Title role (600)

- **Écrans** : /settings, /settings/connections, all net worth and settings dialogs (both)
- **Observé** : Computed styles: settings H2 « Préférences », « Sécurité » etc. are Manrope 22px/400, and dialog titles (« Ajouter à mon patrimoine », « Noter un virement », « Supprimer ton compte ») render regular. The net worth page h2 adds font-semibold (600) by hand, and the guide titles are 700. The same role shows three weights across the zone.
- **Preuve** : .pul-401-captures/networth-settings/30-settings.png; .pul-401-captures/networth-settings/08-asset-form-add.png; dev-browser getComputedStyle: H2 "Préférences" Manrope 22px/400; net-worth h2 600
- **Code** : `frontend/projects/webapp/src/styles.scss:24`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:95`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:281`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:347`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:448`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:479`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:252`
- **Actuel** : mat.theme typography only sets the families, so the M3 brand typescale keeps title-large-weight: regular (400). Features patch it locally with font-semibold.
- **Correction** : Set it once in styles.scss with `@include mat.theme-overrides((title-large-weight: 600, title-medium-weight: 600, headline-small-weight: 600))` (the mixin exists in @angular/material 22.2.7, core/tokens/_system.scss:190) and `mat.dialog-overrides((subhead-weight: 600))`. Then drop the ad-hoc font-semibold on h2s.
- **Règle** : DESIGN.md Typography: Title = Manrope 600, Headline = Manrope 700
- **Effort** : S · **Vérification** : confirmed, settings-page.ts:95 has h2 text-title-large with no weight. mat.theme sets only families, so M3 regular weights apply. mat.theme-overrides exists in 22.2.7 (_system.scss:190). Small caveat: DESIGN says Headline = 700, so set headline-small-weight to 700, or override only dialog subhead-weight to 600.

#### TEMPLATESGOALS-10 · P2 · Section and dialog titles render Manrope 400, below DESIGN's headline 700 / title 600; dialog titles orphan their '?'

- **Écrans** : /budget-templates/details/:id, all dialogs in zone, /savings-goals/:id (both)
- **Observé** : 'Prévisions du modèle' (text-headline-small, no weight) computes to Manrope 400, while 'Ta trajectoire' on the goal page is 600 and page h1s are 700, so headings at the same level look different. Every mat-dialog-title ('Modifier la prévision', 'Modifier l'objectif', 'Suppression impossible', 'Supprimer cet objectif ?') computes to weight 400, the M3 default. The propagation dialog title wraps with '?' alone on the second line. On mobile, the template detail h1 is truncated to 'Budget Mensuel ...' next to the icons.
- **Preuve** : computed #forecasts-heading: Manrope 400 24px; dialog title: Manrope 400; .pul-401-captures/templates-goals/template-edit-line-dialog-desktop.png; .pul-401-captures/templates-goals/demo-template-propagation-dialog.png; .pul-401-captures/templates-goals/template-detail-mobile.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:98-104,198`, `frontend/projects/webapp/src/app/styles/_dialogs.scss:34-40`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-propagation-dialog.ts:33-36`, `frontend/projects/webapp/src/styles.scss:24-37`
- **Actuel** : mat.theme typography sets only the families, so headline/title roles keep M3 regular weights. Dialog subhead weight is not overridden. h1 uses truncate.
- **Correction** : In the global html block of _dialogs.scss add subhead-weight: 600 to mat.dialog-overrides (token dialog-subhead-weight exists in @angular/material 22.2.7 _m3-dialog.scss:38), plus `.mat-mdc-dialog-title { text-wrap: balance }`. Give section h2s an explicit role (font-semibold on template-detail.ts:198, like 'Ta trajectoire'). Put a non-breaking space before '?' in fr.json titles. Replace truncate with line-clamp-2 + text-wrap: balance on detail h1s.
- **Règle** : DESIGN Typography hierarchy (Headline Manrope 700, Title Manrope 600); make-interfaces-feel-better §10 text-wrap balance.
- **Effort** : S · **Vérification** : confirmed, template-detail.ts:198 h2 has text-headline-small with no weight (400). _dialogs.scss sets only container-color. dialog-subhead-weight maps to headline-small-weight (_m3-dialog.scss:38, 400). The h1 truncates. The global weight part overlaps NETWORTH-SETTINGS-6. The '?' orphan and h1 truncate parts are specific to this finding.


### 2.2

#### SHELL-SYSTEM-2 · P2 · Material components outside button/a get no real focus ring (menu items, options, chips, tabs, list items, toggles)

- **Écrans** : User menu (desktop + mobile), Every page with mat-select, chips, tabs, slide toggles, expansion panels (both)
- **Observé** : After opening the user menu from the keyboard and pressing ArrowDown, the focused 'Paramètres' item has outline: none. The only cue is Material's 12% grey state layer, the same 1.2:1 contrast that the team's own comment in styles.scss calls a failure. The global ring only targets :is(button, a) plus the FAB fix.
- **Preuve** : .pul-401-captures/shell-system/d-focus-menu.png; .pul-401-captures/shell-system/d-focus-rail.png; document.activeElement on the menu item: A 'Paramètres' outline=none, offset=2px
- **Code** : `frontend/projects/webapp/src/styles.scss:473-491`, `frontend/projects/webapp/src/styles.scss:22-38`
- **Actuel** : A hand-written :is(button, a):focus-visible outline. mat.strong-focus-indicators() is never included (the comment says so on purpose), so mat-menu-item, mat-option, mat-chip, mat-tab, mat-list-item, mat-slide-toggle and mat-expansion-panel-header have no focus outline.
- **Correction** : In the html theme block add @include mat.strong-focus-indicators((border-color: var(--mat-sys-primary), border-style: solid, border-width: 2px, border-radius: 4px)); without the -theme call. Narrow the hand-written :is(button, a):focus-visible rule to elements that are not Material components (for example :is(button, a):not(.mat-focus-indicator):focus-visible) so Material buttons do not get a double ring. Drop the doubled .mat-mdc-fab-base hack once the FAB gets Material's indicator. Check chips: the mixin forces their label overflow to visible.
- **Règle** : DESIGN.md 'Material focus' + WCAG 1.4.11/2.4.7 (the repo's own 3:1 bar for focus indicators).
- **Effort** : S · **Vérification** : adjusted, Re-checked in the app: after keyboard-opening the user menu and pressing ArrowDown, the active element is A.mat-mdc-menu-item.cdk-keyboard-focused with :focus-visible true, outline-style none and width 0px. Material ships .mat-mdc-menu-item:focus{outline:0} (specificity 0,2,0), which beats :is(button,a):focus-visible (0,1,1). .mat-mdc-option:focus does the same. The proposed mixin exists in 22.2.7. strong-focus-indicators-theme only takes a Sass theme map or a Sass color, so passing var(--mat-sys-primary) to it would not compile. Pass border-color inside the strong-focus-indicators config instead. Lowered to P2: menu and option rows still show a full-row 12% state layer, which stands out more than the button tint the repo comment criticises.


### 2.3

#### SHELL-SYSTEM-9 · P2 · Motion tokens exist but are bypassed: about 40 hard-coded durations, 5 easings, no exit token, and Tailwind ease classes that do not exist

- **Écrans** : Cross-cutting (dashboard hero, savings bars, onboarding stepper, guides, shell) (both)
- **Observé** : --pulpe-motion-fast/base/slow and --pulpe-ease-standard/emphasized are used 51 times, but another ~41 transitions or animations hard-code 100ms to 1.4s (0.4s, 0.3s, 0.55s, 420ms...) with 5 different cubic-beziers. Tailwind duration-700/1000 animate width through transition-all (dashboard hero segments, savings bars). The class ease-emphasized is used 3 times in onboarding, but no --ease-emphasized theme key exists, so the compiled styles.css contains 0 .ease-emphasized rules and those transitions fall back to the default curve. There is no exit duration or accelerate easing to make exits faster than entrances.
- **Preuve** : curl http://localhost:4401/styles.css | grep -c '\.ease-emphasized' -> 0; grep inventory: 12 transition-all, 41 hard-coded durations, duration-700/1000 on width bars
- **Code** : `frontend/projects/webapp/src/styles.scss:100-105`, `frontend/projects/webapp/src/app/styles/vendors/_tailwind.css:207`, `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:209-221`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-savings-summary.ts:134`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:254-259`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:129`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:861`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:903`, `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:138`
- **Actuel** : Tokens live only as CSS variables; Tailwind keeps its own defaults (150ms, cubic-bezier(0.4,0,0.2,1)).
- **Correction** : As proposed: add --pulpe-motion-exit and --pulpe-ease-exit, and map --ease-standard, --ease-emphasized and --ease-exit in @theme inline (this alone fixes the 3 broken onboarding classes). Changing --default-transition-duration and --default-transition-timing-function is a separate, deliberate step with a visual check. Replace transition-all with explicit properties, and animate progress fills with transform: scaleX (origin left).
- **Règle** : DESIGN.md Overview: 'le premium vient de la cohérence des transitions'. impeccable animate timing table. make-interfaces-feel-better: no transition: all, avoid layout-property animation.
- **Effort** : M · **Vérification** : adjusted, Confirmed: ease-emphasized is used at complete-profile-page.ts:194/861/903, but @theme has no --ease-* key, and curl of styles.css finds 0 .ease-emphasized rules. Dashboard-hero segments (209-221) and savings bars (dashboard-savings-summary:134) use motion-safe:transition-all with duration-1000 and duration-700. 11 transition-all uses remain in app/. The Tailwind v4 theme keys proposed (--ease-*, --default-transition-duration, --default-transition-timing-function) are real. Changing the defaults is a global behaviour change, though: every bare transition-* class across the app goes from 150ms to 220ms, so it needs a visual pass.

#### budget-9 · P2 · Micro-mouvements des tuiles hors règles, et reduced-motion ignoré

- **Écrans** : /budget liste annuelle, side sheet, route (both)
- **Observé** : La tuile de mois a transition: all 200ms, grossit à 1.02 au survol (elle bouge sous le pointeur, avec ombre level2) et :active la remet à scale(1), donc sans retour à l'appui. Avec prefers-reduced-motion: reduce émulé, la tuile grossit encore (matrix 1.02, 0.2s) et le side sheet glisse encore (pulpe-slide-in-right 0.32s). Le fondu de route n'a aucun garde non plus.
- **Preuve** : .pul-401-captures/budget/list-desktop-hover.png; dev-browser reduced-motion: tile ['matrix(1.02, 0, 0, 1.02, 0, 0)','0.2s'], sheet ['pulpe-slide-in-right','0.32s']
- **Code** : `frontend/projects/webapp/src/app/ui/calendar/month-tile.ts:131-157`, `frontend/projects/webapp/src/styles.scss:521-523`, `frontend/projects/webapp/src/styles.scss:335`
- **Actuel** : transition: all; hover transform: scale(1.02); active scale(1); aucun @media (prefers-reduced-motion) pour la tuile ni pour le side sheet.
- **Correction** : Tuile: transition-property border-color, background-color, box-shadow, transform en --pulpe-motion-fast / --pulpe-ease-standard. Survol tonal (bordure + surface-container-low) sans scale, :active scale(0.98) sur un enfant. Bloc reduced-motion pour la tuile, .side-sheet-panel et ::view-transition-group(pulpe-page), sur le modèle de budget-grid-card.ts:287-295.
- **Règle** : make-interfaces-feel-better #12 Scale on press, #14 Never transition:all; impeccable animate Hover (l'élément survolé ne bouge pas); DESIGN.md Do: respecter prefers-reduced-motion
- **Effort** : S · **Vérification** : confirmed, month-tile.ts:131-157: transition: all 200ms, :hover scale(1.02) with level2, :active scale(1). .side-sheet-panel has no reduced-motion guard. --pulpe-motion-* tokens do not collapse under reduce (styles.scss:101-103). The route-guard part overlaps NETWORTH-SETTINGS-4.

#### dashboard-10 · P3 · Hero and savings progress: card shrinks on hover, bars animate layout with transition-all for up to 1s

- **Écrans** : /dashboard hero, /dashboard savings summary (desktop)
- **Observé** : Hovering the hero scales the whole 1228px card down to 0.99, which reads as a press and moves the card under the pointer. It also triggers when hovering the nested 'Comparer avec mes comptes' button, and there is no distinct pressed state. The three progress segments use transition-all over 1000ms (they animate flex-grow, a layout property), and the savings bar uses transition-all over 700ms. Both exceed the 100-300ms routine budget and replay on every check or refresh.
- **Preuve** : .pul-401-captures/dashboard/d-light-top.png; .pul-401-captures/dashboard/demo-initial.png
- **Code** : `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:37`, `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:209-223`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-savings-summary.ts:134`
- **Actuel** : motion-safe:transition-transform motion-safe:hover:scale-[0.99] on the section; segments motion-safe:transition-all motion-safe:duration-1000; savings fill motion-safe:transition-all motion-safe:duration-700
- **Correction** : Segments: transition-property flex-grow over about 400ms with var(--pulpe-ease-standard). Savings fill: transform scaleX with origin-left over about 300ms. Hero, optional: move scale(0.99) from :hover to :active and give hover an 8% state layer.
- **Règle** : skill: never transition: all, avoid animating layout properties, 150-300ms routine; impeccable animate: hover must not move the element itself
- **Effort** : S · **Vérification** : adjusted, Bars confirmed: the segments use motion-safe:transition-all duration-1000 on flex-grow, and the savings fill uses transition-all duration-700. These overlap SHELL-SYSTEM-9's transition-all clean-up. The hero hover reasoning is weak: the code comment (dashboard-hero.ts:30-35) says a control stretches its hit area over the whole card, so the entire card is clickable and :has(.hero-action:hover) would match the same area as plain hover. A 0.99 hover scale on a clickable card is subtle, and the remaining issue is only the press-like metaphor.


### 2.4

#### SHELL-SYSTEM-4 · P3 · Main content surface has a 12px radius that wraps 16-24px cards, and radii drift across Tailwind steps

- **Écrans** : App shell desktop (all pages), Error alert, Settings, savings goals, templates (desktop)
- **Observé** : The rounded content panel computes border-radius: 12px (Tailwind rounded-xl). Inside it, the Prévisions and Mouvements cards and the hero use about 24-32px, so the inner corners are rounder than the container, which looks off at the top-right corner where the toolbar bleeds. Across the code, 4 radius systems coexist: rounded-lg (8px, 16 uses, including ui/error-alert), rounded-xl (12px, 24 uses), rounded-2xl/3xl, rounded-corner-* (26) and var(--pulpe-surface-radius-*) (22).
- **Preuve** : .pul-401-captures/shell-system/d-scrolled-full.png; getComputedStyle(mat-sidenav-content > div).borderRadius = 12px; grep counts of rounded-* across app/
- **Code** : `frontend/projects/webapp/src/app/layout/main-layout.ts:230`, `frontend/projects/webapp/src/app/ui/error-alert/error-alert.ts:11`, `frontend/projects/webapp/src/app/styles/vendors/_tailwind.css:261-271`, `frontend/projects/webapp/src/styles.scss:94-96`
- **Actuel** : Shell panel [class.rounded-xl]; Tailwind @theme maps only Material corner-* tokens; the DESIGN radii exist only as --pulpe-surface-radius-* CSS variables, which Tailwind classes cannot use.
- **Correction** : Add --radius-panel, --radius-card and --radius-hero to @theme inline, mapped to the --pulpe-surface-radius-* tokens. Move the shell surface to the panel or card role (at least 16px, per DESIGN's panel radius) and error-alert to rounded-panel. Migrate the rounded-lg and rounded-xl uses gradually.
- **Règle** : DESIGN.md Shapes: 16/24/32/full, 'rayons concentriques'. Three-Layer Token Rule. make-interfaces-feel-better: concentric radius.
- **Effort** : M · **Vérification** : adjusted, Code confirmed: main-layout.ts:230 uses rounded-xl (12px), error-alert uses rounded-lg, the @theme block maps only the Material corner-* tokens, and the --pulpe-surface-radius-* tokens cannot be used as Tailwind classes. The concentric-radius argument is weak: cards sit about 32px inside the panel, so their corners do not nest against the panel corner. The real defect is the radius vocabulary drifting away from DESIGN's 16/24/32 scale, which is a P3 consistency issue. Adding --radius-panel/card/hero to @theme inline is valid Tailwind v4.

#### TEMPLATESGOALS-9 · P2 · Radius scale drifts off the 16/24/32/full system across the zone

- **Écrans** : /budget-templates/details/:id, /savings-goals/:id, goal deletion / plan apply / propagation dialogs (both)
- **Observé** : The zone uses rounded-xl (12px) 15 times, rounded-corner-medium (12px) 6 times, rounded-lg (8px) twice, rounded-2xl (16px) 8 times and rounded-3xl (24px) for the template hero, whose token is 32px. On the goal page, the 16px stat tile sits next to a 16px chart panel and 12px rows in the deletion dialog inside a 28px dialog, so the radii are not concentric.
- **Preuve** : grep -o rounded-* in feature/budget-templates + feature/savings-goals: 15 rounded-xl, 8 rounded-2xl, 6 rounded-corner-medium, 2 rounded-lg, 1 rounded-3xl; .pul-401-captures/templates-goals/goal-delete-dialog-desktop.png; .pul-401-captures/templates-goals/template-detail-desktop-light.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:140`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-propagation-dialog.ts:76`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-deletion-dialog/goal-deletion-dialog.html:43,55,68,82,134,219`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-plan-apply-dialog.ts:99,222,252`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-month-timeline.ts:89,467`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.ts:61`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-plan-repair-callout.ts:25`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-plan-simulator-toolbar.ts:126`
- **Actuel** : Raw Tailwind radius utilities chosen per component.
- **Correction** : Expose the existing tokens as Tailwind theme radii (--radius-panel: var(--pulpe-surface-radius-panel), --radius-card, --radius-hero in vendors/_tailwind.css next to --radius-corner-large). Then replace: template hero rounded-3xl -> rounded-hero (32px). Panels, tiles and callouts -> rounded-panel (16px). Rows nested in a 28px dialog with 24px padding -> 16px or less, kept concentric. Toggle chips (rounded-lg) -> rounded-full.
- **Règle** : DESIGN Shapes: 16 / 24 / 32 / full, concentric; make-interfaces-feel-better §1 concentric radius.
- **Effort** : M · **Vérification** : confirmed, Grep over both features: 15 rounded-xl, 8 rounded-2xl, 6 rounded-corner-medium, 2 rounded-lg, 1 rounded-3xl (hero, 24px while the hero token is 32px). The --pulpe-surface-radius-* tokens exist (styles.scss:94-96) but are not exposed to Tailwind.


### 2.5

#### NETWORTH-SETTINGS-11 · P2 · Global polish gaps: no font smoothing, no text-wrap balance/pretty

- **Écrans** : /settings, /net-worth, intro dialog (both)
- **Observé** : Light text on the dark theme renders visibly heavier than in light mode (settings descriptions, helper texts). Headings and short paragraphs break badly: the mobile intro title leaves « endroit » alone on a line, and the hero subtitle splits « au 12 / décembre 2026 ». grep finds no -webkit-font-smoothing and no text-wrap anywhere in styles.scss, app/styles or the zone.
- **Preuve** : .pul-401-captures/networth-settings/40-dark-settings.png; .pul-401-captures/networth-settings/91-m-intro.png; .pul-401-captures/networth-settings/21b-m-nw-full.png; grep 'font-smoothing|text-wrap|antialiased' src/styles.scss src/app/styles → no match
- **Code** : `frontend/projects/webapp/src/styles.scss:22`
- **Actuel** : No root smoothing, and no wrapping strategy on headings.
- **Correction** : In styles.scss: `html { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }`, `h1, h2, h3, .mat-mdc-dialog-title { text-wrap: balance; }`, `p { text-wrap: pretty; }`. This is systemic and fixes every zone at once.
- **Règle** : make-interfaces-feel-better §8 font smoothing, §10 text wrapping
- **Effort** : S · **Vérification** : confirmed, No font-smoothing and no global text-wrap in styles.scss or app/styles. A few components use text-balance locally (state-card, dashboard-hero, welcome), so this is a global gap, not a total absence.

#### SHELL-SYSTEM-13 · P3 · Base polish gaps and dead or broken global CSS (font smoothing, text-wrap, undefined tokens)

- **Écrans** : Global (both)
- **Observé** : body computes -webkit-font-smoothing: auto, and headings have no text-wrap: balance. Several global rules point at tokens that do not exist, which the computed :root confirms are empty: .animate-fadeIn uses --mat-sys-motion-easing-emphasized (so the animation shorthand is invalid; it is also unused), styles.scss body uses --mat-sys-typescale-body-medium-font-family-name, and Tailwind maps --color-surface-container-medium to a token that does not exist. Leftover boilerplate (loading-surface-container*, the --animate-fadeIn/marquee utilities, spinner duration overrides that duplicate Material's own reduced-motion handling, a drop-shadow filter on spinners) has 0 usages. The body font family is declared in 3 places.
- **Preuve** : getComputedStyle(body)['-webkit-font-smoothing'] = auto; getComputedStyle(:root): --mat-sys-motion-easing-emphasized='', --mat-sys-typescale-body-medium-font-family-name='', --mat-sys-surface-container-medium=''; grep: animate-fadeIn 0, loading-surface-container 0, surface-container-medium 0 usages
- **Code** : `frontend/projects/webapp/src/styles.scss:62-81`, `frontend/projects/webapp/src/app/styles/_base.scss:11-66`, `frontend/projects/webapp/src/app/styles/vendors/_tailwind.css:4-21`, `frontend/projects/webapp/src/app/styles/vendors/_tailwind.css:229`, `frontend/projects/webapp/src/app/styles/vendors/_tailwind.css:363-400`
- **Actuel** : Installed ngm-dev boilerplate kept alongside the Pulpe tokens.
- **Correction** : As proposed (font smoothing on body, text-wrap balance on h1-h3 and pretty on p, one font declaration, delete the dead blocks and the surface-container-medium mapping), but keep the .pulpe-loading-indicator rule, or remove it only as a deliberate visual change to the loading button.
- **Règle** : make-interfaces-feel-better: font smoothing, text wrapping. impeccable polish: remove obsolete styles.
- **Effort** : S · **Vérification** : adjusted, Mostly confirmed: .animate-fadeIn in _base.scss references the undefined --mat-sys-motion-easing-emphasized and is unused; body uses the undefined --mat-sys-typescale-body-medium-font-family-name (it falls back to DM Sans, and Tailwind base sets the font again); --color-surface-container-medium maps to a token that does not exist; loading-surface-container* and the marquee utilities are unused. One claim is wrong: the drop-shadow filter on .pulpe-loading-indicator is used by loading-button.ts:32, plan-budgets-dialog.ts:191 and templates-list.ts:61, so it is not dead. _base.scss and _dialogs.scss are files installed by ngm-dev, so edits diverge from the vendor copy.


### 2.6

#### ENTRY-2 · P1 · Primary CTA treatment never renders and entry button heights are inconsistent

- **Écrans** : /welcome, /login, /signup, /forgot-password, /setup-vault-code (both)
- **Observé** : On welcome the primary 'Essayer sans compte' is 40px tall with box-shadow:none, while the secondary 'S'inscrire avec email' is 48px. The primary is the shortest button in the stack (heights 40/40/40/48). Login, signup and forgot CTAs compute 40px even though pulpe-loading-button sets h-12. The documented 'Primary action' shadow vocabulary (inner highlight, green shadow, 1px hover lift) never appears in the app.
- **Preuve** : .pul-401-captures/entry/d-light-welcome.png; .pul-401-captures/entry/m-light-welcome.png; dev-browser eval on .pulpe-demo-primary button: attrs [class, mat-ripple-loader-*, type, data-testid] (no matButton attribute), boxShadow 'none', height '40px'; dev-browser eval on login submit: class '... h-12 w-full ...' height 40px; grep pulpe-primary-cta in *.ts: 0 uses
- **Code** : `frontend/projects/webapp/src/styles.scss:250-285 (selectors .pulpe-primary-cta and .pulpe-demo-primary button[matButton="filled"])`, `frontend/projects/webapp/src/app/ui/loading-button/loading-button.ts:61 (h-12 loses to Material height token)`, `frontend/projects/webapp/src/app/feature/welcome/welcome-page.ts:110 and :160 (!h-12 only on the email button)`, `frontend/DESIGN.md Components > Buttons and Shadow Vocabulary`
- **Actuel** : `[matButton]="variant()"` is a property binding, so the DOM never carries a matButton attribute and the attribute selector matches nothing. The Tailwind h-12 utility sits in @layer utilities and loses to Material's unlayered container-height token. `.pulpe-primary-cta` is unused.
- **Correction** : Fix it once in LoadingButton: in its styles, :host { @include mat.button-overrides((filled-container-height: 48px, outlined-container-height: 48px, tonal-container-height: 48px, text-container-height: 48px)); } and drop the h-12 class. Add .pulpe-demo-primary { @include mat.button-overrides((filled-container-height: 52px)); } in styles.scss. Retarget the CTA elevation to .pulpe-demo-primary .mat-mdc-unelevated-button, or delete it along with its DESIGN line. Remove the !h-12 on the welcome email button and the height: 3.25rem !important hack.
- **Règle** : DESIGN.md Buttons (loading button 48px, demo CTA 52px, Primary action shadow); One Primary Action Rule (the primary must lead the stack); 'Do use mat.*-overrides()'
- **Effort** : S · **Vérification** : adjusted, Re-checked at 1440x900 on /welcome: 'Try without an account' (the demo primary) measures 40px with box-shadow none and has no matButton attribute, while 'Sign up with email' measures 48px. [matButton]="variant()" is a property binding, so the attribute selector in styles.scss:250-285 never matches. The Tailwind h-12 utility (layered) loses to Material's unlayered height token. This contradicts DESIGN (loading button 48px, demo CTA 52px) and inverts the One Primary Action hierarchy. The flaw is in LoadingButton itself, so scoping the fix to .pulpe-entry-shell would leave every other pulpe-loading-button at 40px. inlineStyleLanguage is scss, so the component can include the mixin.

#### ENTRY-3 · P2 · Color and size utilities on mat-icon are silently ignored: hero icons render ink and 24px

- **Écrans** : /setup-vault-code, /enter-vault-code, /recover-vault-code, /forgot-password (success), /reset-password (invalid) (both)
- **Observé** : The setup-vault lock has class text-primary but computes rgb(24,29,23) (on-surface ink). The same happens to the enter-vault lock_open and the recover-vault key. The forgot-password success icon (text-6xl text-primary, no `!`) renders as a 24px black glyph lost above the message. The reset-password link_off/block icons with text-6xl are 24px too. Icons sized with `!` (setup, recover) are 60px and the enter-vault one is 40px, so the same 'hero icon' slot has three sizes and no color.
- **Preuve** : .pul-401-captures/entry/d-light-after-signup.png; .pul-401-captures/entry/d-light-forgot-success.png; .pul-401-captures/entry/d-light-recover-vault.png; .pul-401-captures/entry/d-light-reset.png; dev-browser eval: 'lock: text-6xl! w-auto! h-auto! text-primary ... color rgb(24, 29, 23) height 60'; grep: 34 <mat-icon> tags app-wide carry a text-* color utility (each one without `!` is suspect)
- **Code** : `frontend/projects/webapp/src/app/feature/auth/setup-vault-code/setup-vault-code.ts:70`, `frontend/projects/webapp/src/app/feature/auth/enter-vault-code/enter-vault-code.ts:59`, `frontend/projects/webapp/src/app/feature/auth/recover-vault-code/recover-vault-code.ts:100`, `frontend/projects/webapp/src/app/feature/auth/forgot-password/forgot-password.ts:115`, `frontend/projects/webapp/src/app/feature/auth/reset-password/reset-password.ts:56,75`, `frontend/projects/webapp/src/app/feature/auth/mcp-consent/mcp-consent.ts:123`
- **Actuel** : Tailwind v4 utilities live in @layer utilities. Material's unlayered .mat-icon rules (color: var(--mat-icon-color, inherit), fixed 24px box) beat them unless a `!` is added, which is done inconsistently.
- **Correction** : As proposed: one entry hero-icon treatment (a container circle, colour set with mat.icon-overrides((color: ...)) and the size in component SCSS), reused by setup, enter, recover, forgot-success and reset. Then audit the remaining text-* colour utilities on mat-icon across the app.
- **Règle** : DESIGN.md 'Do use mat.*-overrides()'; make-interfaces-feel-better icons.md (one icon, recolored by state via currentColor); Three-Layer Token Rule
- **Effort** : S · **Vérification** : adjusted, Mechanism confirmed in Material 22: .mat-icon { color: var(--mat-icon-color, inherit); height: 24px; width: 24px } is unlayered, so Tailwind's layered text-primary and size utilities lose unless written with !. Code matches the cited lines, for example forgot-password.ts:115 'text-6xl text-primary' with no !, and setup-vault and enter-vault use different ! sizes. Lowered to P2: hero icons render in ink, smaller or inconsistent, which is cosmetic; flows are not blocked. The root cause (Tailwind utilities losing to unlayered Material CSS) is the same as in ENTRY-2.

#### NETWORTH-SETTINGS-8 · P2 · Settings re-implements the loading button with inline mat-spinner (9 places)

- **Écrans** : /settings, change password / PIN / recovery key / delete account dialogs (both)
- **Observé** : Save, Régénérer, Supprimer le compte and the dialog submit buttons swap in a 20px mat-spinner plus mr-2 inside a matButton. Their width and height change while loading, and the busy state is not announced, unlike ui/loading-button (fixed 48px height, aria-live label).
- **Preuve** : grep 'mat-spinner diameter' feature/settings feature/net-worth → 9 hits in 6 settings files
- **Code** : `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:238`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:423`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:506`, `frontend/projects/webapp/src/app/feature/settings/components/change-pin-dialog.ts`, `frontend/projects/webapp/src/app/feature/settings/components/change-password-dialog.ts`, `frontend/projects/webapp/src/app/feature/settings/components/delete-account-dialog.ts`, `frontend/projects/webapp/src/app/feature/settings/components/regenerate-recovery-key-dialog.ts`, `frontend/projects/webapp/src/app/feature/settings/components/verify-recovery-key-dialog.ts`, `frontend/projects/webapp/src/app/ui/loading-button/loading-button.ts`
- **Actuel** : Each button has its own <span class=flex><mat-spinner diameter=20 class=mr-2/>label</span>.
- **Correction** : Replace them with <pulpe-loading-button> (keep its warn-theme class on the delete button).
- **Règle** : DESIGN.md Don't: recreate a chip, empty state or loading button already present in app/ui
- **Effort** : S · **Vérification** : confirmed, 9 mat-spinner hits across 6 settings files. ui/loading-button exists, and DESIGN Don't forbids recreating it.


### 2.7

#### SHELL-SYSTEM-6 · P2 · Bottom sheets: square top corners on phones, heavy M2 shadow, exit slower than enter

- **Écrans** : Every mobile bottom sheet (add expense seen; reconcile, spread occurrences, budget sheets) (mobile)
- **Observé** : On a 390px phone, the add-expense sheet has border-radius 0px (square top edge under the drag handle). Angular Material only applies its 28px top radius at the medium size and up, so all phones get square sheets. It also keeps Material's M2 3-layer shadow, and it closes in 375ms (_mat-bottom-sheet-exit) after opening in 195ms. After submitting, the closing sheet is still sliding down while the snackbar is already up.
- **Preuve** : .pul-401-captures/shell-system/m-grid3.png; .pul-401-captures/shell-system/m-grid5.png; computed .mat-bottom-sheet-container borderRadius=0px; node_modules/@angular/material/fesm2022/bottom-sheet.mjs:115 (radius only on -medium/-large/-xlarge; enter 195ms, exit 375ms)
- **Code** : `frontend/projects/webapp/src/app/styles/_dialogs.scss:34-40`, `frontend/projects/webapp/src/app/styles/_reconcile-dialog.scss:46`
- **Actuel** : No global bottom-sheet styling; dialogs get a container colour override only.
- **Correction** : In _dialogs.scss: .mat-bottom-sheet-container { border-top-left-radius: var(--pulpe-surface-radius-card); border-top-right-radius: var(--pulpe-surface-radius-card); box-shadow: none; } and .mat-bottom-sheet-container-animations-enabled.mat-bottom-sheet-container-exit { animation-duration: 200ms; }. Material only finishes the close when the exit animation's animationend fires, so changing the duration is safe.
- **Règle** : DESIGN.md Shapes (no inconsistent corners) and Tonal-First. M3 bottom sheet spec (28dp top corners). impeccable animate: exit faster than entrance.
- **Effort** : S · **Vérification** : adjusted, Confirmed in the Material 22.2.7 source: the 28px top radius only applies to .mat-bottom-sheet-container-medium/large/xlarge, the base container carries an M2 three-layer shadow, enter is 195ms and exit is 375ms. The app has no global sheet styling. mat.bottom-sheet-overrides(container-shape) would not help on phones, because the radius is never applied below medium, so a direct rule is needed. The proposed exit rule loses on specificity: Material's selector is .mat-bottom-sheet-container-animations-enabled.mat-bottom-sheet-container-exit (0,2,0).

#### dashboard-6 · P2 · Bottom sheet has square top corners on phones and its header scrolls away

- **Écrans** : add-transaction bottom sheet (mobile) (mobile)
- **Observé** : The 'Noter une dépense' sheet starts with a flat, square top edge, which looks like M2. Angular Material 22 only rounds the container at medium widths and up, and the computed border-top-left-radius on the phone is 0px. Once the content scrolls (721px of content in a 675px sheet), the drag handle, title and close button scroll out of view.
- **Preuve** : .pul-401-captures/dashboard/m-sheet-open.png; .pul-401-captures/dashboard/m-sheet-bottom.png; .pul-401-captures/dashboard/m-dark-sheet.png; node_modules/@angular/material/fesm2022/bottom-sheet.mjs: radius only on .mat-bottom-sheet-container-medium/large/xlarge
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/services/add-transaction-dialog.service.ts:49`, `frontend/projects/webapp/src/app/feature/current-month/components/add-transaction-bottom-sheet.ts:43-60`, `frontend/projects/webapp/src/styles.scss`
- **Actuel** : MatBottomSheet.open(AddTransactionBottomSheet, {...}) with no panelClass; handle and header inside the scrolling container
- **Correction** : Keep only the header part: make the drag handle and title row of the add-transaction sheet sticky (sticky top-0 on the sheet surface background), mirroring its sticky actions row, or reuse the flex-column scrolling-body pattern from .pulpe-reconcile-sheet. The radius is handled by SHELL-SYSTEM-6.
- **Règle** : M3 bottom sheet shape; DESIGN.md Shapes radius scale; skill: concentric radii
- **Effort** : S · **Vérification** : adjusted, The square phone corners duplicate SHELL-SYSTEM-6, which fixes every sheet globally. A global .mat-bottom-sheet-container rule needs no panelClass, so the shared 'pulpe-sheet' class is unnecessary. The scrolling-away header is a separate valid issue: add-transaction-bottom-sheet.ts:43-60 keeps the handle and title inside the scrolling container, and the repo already solved the same problem for the reasons sheet in _reconcile-dialog.scss.

#### SHELL-SYSTEM-7 · P2 · Side sheet stacks a slide with Material's zoom-fade on open, then vanishes in 75ms with no slide-out

- **Écrans** : Budget details: item panel and spread occurrences (desktop side sheet) (desktop)
- **Observé** : At 25% speed, the side sheet slides in (pulpe-slide-in-right 320ms) while Material's dialog enter scales it from 0.8 and fades it in (150ms), so it arrives semi-transparent and zoomed. On Escape it just fades in 75ms, with no movement back to the right edge.
- **Preuve** : .pul-401-captures/shell-system/d-side-grid.png; CDP log: pulpe-slide-in-right 320ms + transform 150ms cubic-bezier(0,0,0.2,1) + opacity 150ms on open; opacity 75ms on close
- **Code** : `frontend/projects/webapp/src/styles.scss:505-533`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-dialog.service.ts:305-314`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid.ts:95-101`
- **Actuel** : .side-sheet-panel adds an enter keyframe on top of the default MatDialog animation and has no exit counterpart.
- **Correction** : Use one shared SIDE_SHEET_CONFIG with enterAnimationDuration: '0ms' and exitAnimationDuration: '200ms'. Add .side-sheet-panel .mat-mdc-dialog-container.mdc-dialog--closing .mat-mdc-dialog-surface { transform: translateX(100%); transition: transform 200ms <exit easing>; } and .side-sheet-panel .mdc-dialog--closing .mat-mdc-dialog-inner-container { transition: opacity 200ms linear; } (or keep the opacity at 1) so the slide-out stays visible. Disable both under reduced motion.
- **Règle** : impeccable animate: one material idea per transition, exit mirrors entrance and is faster. DESIGN.md Layout: 'les side sheets glissent depuis la droite'.
- **Effort** : S · **Vérification** : adjusted, Confirmed: .side-sheet-panel (styles.scss:505-533) adds pulpe-slide-in-right on top of MatDialog's default scale(0.8)-to-none plus fade enter, and neither config (dialog.service:305-314, budget-grid:95-101) sets an animation duration. enterAnimationDuration and exitAnimationDuration are real MatDialogConfig options. The exit part of the proposal would not show, though: Material hard-codes .mdc-dialog--closing .mat-mdc-dialog-inner-container { transition: opacity 75ms linear }, so the content is invisible after 75ms, long before a 200ms slide ends.


### 2.8

#### SHELL-SYSTEM-11 · P2 · Snackbars configured call by call (57 calls, 3-8s) and covering the extended FAB on mobile

- **Écrans** : Dashboard mobile after any action, Every snackbar (mobile)
- **Observé** : After saving an expense, the 'Enregistré : Café test polish / Annuler' snackbar sits at the bottom of the screen right over the 'Noter une dépense' extended FAB, which stays hidden behind it for the whole display time. There are 57 snackBar.open calls with durations of 3000, 4000, 5000, 6000 and 8000ms, positions repeated per call, and no MAT_SNACK_BAR_DEFAULT_OPTIONS. Each of the 3 FABs also re-declares --mat-fab-container-color locally.
- **Preuve** : .pul-401-captures/shell-system/m-grid5.png; snackbar rect top=788 bottom=836 on a 844px viewport, FAB at the same height; grep: duration 5000 x32, 3000 x11, 8000 x5, 4000 x5, 6000 x1
- **Code** : `frontend/projects/webapp/src/app/core/core.ts:105-130`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:631`, `frontend/projects/webapp/src/app/core/currency/form/stale-rate-notifier.ts:17`, `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:244`, `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:566`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.ts:88`
- **Actuel** : Per-call config; nothing coordinates the snackbar with the FAB.
- **Correction** : Provide MAT_SNACK_BAR_DEFAULT_OPTIONS { duration: 5000 } in core and keep explicit durations only for undo (UNDO_WINDOW_MS) and the long error cases. To lift the FAB on handset only, use the independent translate property, which an animated transform does not override: @media handset { body:has(.mat-mdc-snack-bar-container) .mat-mdc-extended-fab { translate: 0 -64px; } } with a translate transition, or a handset panelClass with margin-bottom: calc(88px + env(safe-area-inset-bottom)). Move the FAB colour into one global mat.fab-overrides.
- **Règle** : impeccable polish: states connect instead of colliding. DESIGN.md: 'Do utiliser les mixins mat.*-overrides()', and a shared pattern over one-offs.
- **Effort** : S · **Vérification** : adjusted, Confirmed: no MAT_SNACK_BAR_DEFAULT_OPTIONS, 57 snackBar.open calls with durations from 3000 to 8000ms, and 3 local --mat-fab-container-color declarations. On handset, the bottom-centre snackbar overlaps the bottom-right extended FAB. The proposed transform rule would never apply: re-checked in the app, the dashboard FAB keeps a finished fab-scale-in animation with fill 'both' that pins transform to scale(1) (computed transform stays matrix(1,0,0,1,0,0) even on :hover). An animation's held value beats any plain transform declaration. The overlap only exists on handset; on desktop the snackbar sits bottom centre and the FAB bottom right.

#### dashboard-4 · P3 · FAB: bouncy remount, self-moving hover, Material tokens overridden by hand

- **Écrans** : /dashboard (all states) (both)
- **Observé** : Every arrival on /dashboard replays an overshoot keyframe (scale 0 -> 1.08 -> 1) on the FAB, and it runs during the route crossfade. On hover the FAB grows to 1.05 and moves under the pointer, and on press it shrinks to 0.95, below the 0.96 floor. Its colour and elevation are forced with a raw background and box-shadow instead of the FAB tokens.
- **Preuve** : .pul-401-captures/dashboard/vt-strip.png; .pul-401-captures/dashboard/d-light-top.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:556-611`
- **Actuel** : --mat-fab-container-color + background: var(--mat-sys-primary); box-shadow level3; :hover scale(1.05) level4; :active scale(0.95); @keyframes fab-scale-in 0/70%(1.08)/100%
- **Correction** : Replace the overshoot with a short opacity plus scale(0.9 to 1) ease-out entrance with no fill-mode 'both', or remove the entrance. Delete the dead :hover and :active transform rules, or move press feedback to the 'scale' property at 0.96. Set colour and elevation via mat.fab-overrides((container-color: var(--mat-sys-primary), foreground-color: var(--mat-sys-on-primary), extended-container-elevation-shadow: var(--mat-sys-level3), extended-hover-container-elevation-shadow: var(--mat-sys-level4), extended-pressed-container-elevation-shadow: var(--mat-sys-level1))) on .fab-button.
- **Règle** : skill: scale on press 0.96, never below 0.95; no bounce by reflex; hover must not move the element itself; DESIGN.md: adapt Material through mat.*-overrides()
- **Effort** : S · **Vérification** : adjusted, Partly wrong. Re-checked in the app: hovering the FAB leaves the computed transform at matrix(1,0,0,1,0,0), because the finished fab-scale-in animation with fill 'both' holds transform: scale(1) and overrides the :hover scale(1.05) and :active scale(0.95) declarations. So the hover never moves the FAB, and the hover and press rules are dead code. What is real: the overshoot entrance (0 to 1.08 to 1) plays on every arrival on /dashboard, and colour and elevation are forced with raw background and box-shadow. Also, the extended FAB reads the extended-* elevation tokens, not the plain ones named in the proposal.

#### budget-10 · P2 · Le FAB étendu masque du contenu et réinvente le style Material

- **Écrans** : /budget/:id détail (both)
- **Observé** : « Ajouter une prévision » reste fixe et masque la barre de recherche, des montants et des toggles « À pointer » pendant le défilement (mobile et desktop). Il entre avec un dépassement (scale 0 -> 1.08 -> 1), grossit à 1.05 au survol et descend à 0.95 à l'appui. Ses couleurs et ses ombres sont forcées par des déclarations brutes.
- **Preuve** : .pul-401-captures/budget/details-mobile-strip-a.png; .pul-401-captures/budget/details-desktop-grid-2.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.ts:82-125`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:151`
- **Actuel** : background/color/box-shadow en var(--mat-sys-*), keyframe fab-scale-in avec overshoot 1.08, hover scale(1.05).
- **Correction** : Create one global .pulpe-fab (styles/), used by budget-details-page, template-detail and current-month. Colours and elevation via mat.fab-overrides. Enter opacity plus scale(.9) to 1 with no overshoot, no hover scale, :active scale(.96). On handset, collapse to an icon FAB when scrolling down.
- **Règle** : DESIGN.md Three-Layer Token Rule + Do: utiliser les mixins mat.*-overrides(); impeccable animate: pas de rebond par réflexe
- **Effort** : S · **Vérification** : adjusted, Confirmed at budget-details-page.ts:82-125: raw background/color/box-shadow from --mat-sys-* in the feature, fab-scale-in overshooting to 1.08, hover 1.05, active 0.95. The same block is copy-pasted in current-month.ts and template-detail.ts (TEMPLATESGOALS-17), so the fix is one shared class, not three.

#### TEMPLATESGOALS-12 · P2 · Mobile: the extended FAB covers the snackbar, the empty-state CTA and the last card

- **Écrans** : /budget-templates/details/:id (mobile)
- **Observé** : At 390px, after deleting the last line, the 'Prévision supprimée' snackbar lands on top of the extended FAB, and the empty state's own 'Ajouter une prévision' button sits behind the FAB. With lines, the FAB covers the bottom of the visible card. The two identical CTAs are stacked on top of each other.
- **Preuve** : .pul-401-captures/templates-goals/demo-template-after-delete-line-mobile.png; .pul-401-captures/templates-goals/template-detail-mobile.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:217-226,232-236,241-270`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-empty-state.ts:17-25`
- **Actuel** : position: fixed FAB at bottom 24px + safe-area, always extended. Snackbars open with no offset. Empty state renders its own filled CTA.
- **Correction** : Hide the FAB when lines().length === 0 (the empty-state CTA is enough). On handset, collapse the FAB to icon-only after the first scroll (M3 extended FAB behavior) and give snackbars from this page a panelClass that raises them above the FAB (or open them with viewContainerRef so MatSnackBar positions above it). Keep padding-bottom in sync with the FAB height plus the safe area.
- **Règle** : Responsive layout: no overlap of interactive layers; One Primary Action; touch reachability.
- **Effort** : S · **Vérification** : confirmed, Fixed extended FAB plus the empty-state filled CTA (template-empty-state.ts:17-25). The mobile screenshots show the snackbar over the FAB and the empty-state CTA behind it.

#### TEMPLATESGOALS-17 · P3 · Extended FAB motion overshoots (scale 1.08 keyframe, hover 1.05, press 0.95) and is duplicated in three features

- **Écrans** : /budget-templates/details/:id (both)
- **Observé** : The FAB enters with a scale 0 -> 1.08 -> 1 bounce, grows 5% on hover and shrinks to 0.95 on press. The same block is copy-pasted in current-month.ts and budget-details-page.ts. The overshoot reads as a reflex bounce on a calm finance screen.
- **Preuve** : grep -rln fab-scale-in feature/ -> current-month.ts, template-detail.ts, budget-details-page.ts
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:241-291`
- **Actuel** : @keyframes fab-scale-in with 70% { scale(1.08) }, :hover scale(1.05), :active scale(0.95).
- **Correction** : Move one .pulpe-fab class into global styles: enter opacity 0 + scale(.9) -> 1 over var(--pulpe-motion-base) with var(--pulpe-ease-emphasized) (no overshoot), no hover scale (keep the level3 -> level4 shadow), :active scale(0.96) for 100ms. Keep the reduced-motion block. Coordinate with the dashboard and budget zones, which own the other two copies.
- **Règle** : make-interfaces-feel-better §12 (press 0.96, never below 0.95); no bounce by reflex.
- **Effort** : S · **Vérification** : confirmed, fab-scale-in is copied in current-month.ts, template-detail.ts and budget-details-page.ts. Same fix as budget-10 (one global .pulpe-fab).


### 2.9

#### SHELL-SYSTEM-5 · P3 · Scrolled toolbar uses a grey M2 drop shadow that disappears in dark mode

- **Écrans** : App shell desktop and mobile, any scrolled page, light + dark (both)
- **Observé** : Once the page scrolls, mat-toolbar (and the mobile breadcrumb) gets box-shadow: var(--mat-sys-level2), a neutral grey 3-layer shadow that reads as Material 2 on the light sage surface. In dark mode it cannot be seen at all, so the toolbar merges with the content scrolling under it.
- **Preuve** : .pul-401-captures/shell-system/d-scrolled-full.png; .pul-401-captures/shell-system/d-dark-scrolled-menu.png; .pul-401-captures/shell-system/m-grid6.png
- **Code** : `frontend/projects/webapp/src/app/layout/main-layout.ts:646-653`, `frontend/projects/webapp/src/app/layout/main-layout.ts:287-292`
- **Actuel** : mat-toolbar.scrolled, .breadcrumb-mobile.scrolled { box-shadow: var(--mat-sys-level2); clip-path: inset(...) }
- **Correction** : Optional: on .scrolled, add a tonal step (background-color var(--mat-sys-surface-container), with a transition on the motion tokens) so the scrolled state stays readable in dark mode. Keep or drop the shadow as a style call. Remove the unused color="primary".
- **Règle** : DESIGN.md Tonal-First Rule ('une différence de niveau commence par une surface Material'); M3 top app bar on-scroll container colour.
- **Effort** : S · **Vérification** : adjusted, Code confirmed at main-layout.ts:646-653: mat-toolbar.scrolled uses box-shadow var(--mat-sys-level2) plus a clip-path, and color="primary" is set on mat-toolbar. However, DESIGN's Shadow Vocabulary allows Material level 2 for 'surfaces dont l'élévation traduit un état', and the Tonal-First Rule allows a shadow when the element floats. A scrolled toolbar fits both, so the light-mode shadow follows the rules. What stands is the weak separation in dark mode, so this is P3 polish.


### 2.10

#### SHELL-SYSTEM-8 · P2 · Navigation rail: hover fills and zooms icons, the whole nav dims on every navigation, transition-all, width set by label length

- **Écrans** : Desktop navigation rail (all pages) (desktop)
- **Observé** : Hovering an inactive item (Budgets) fills its icon and scales it to 110%, so hover looks like the active state. Every navigation slower than 100ms sets all rail and drawer items to opacity 0.5 with pointer-events none (6 opacity transitions logged per route change), which flashes the whole nav and blocks a quick change of mind. The pill and icon use transition-all. Every item also carries a tooltip on top of its visible label (some repeat it, Budgets says 'Planifie tous tes mois'). The rail width comes from the longest label (116px in French: 'Tableau de bord' is 91px), so it changes per language.
- **Preuve** : .pul-401-captures/shell-system/d-ds-top.png; .pul-401-captures/shell-system/vt-grid.png; computed rail pill transition-property: all, 0.2s; sidenav width 116.3px
- **Code** : `frontend/projects/webapp/src/app/layout/main-layout.ts:156-157`, `frontend/projects/webapp/src/app/layout/main-layout.ts:179-200`, `frontend/projects/webapp/src/app/layout/main-layout.ts:182-183`, `frontend/projects/webapp/src/app/layout/main-layout.ts:123`, `frontend/projects/webapp/src/app/layout/main-layout.ts:608-620`
- **Actuel** : group-hover:icon-filled + group-hover:scale-110 + transition-all duration-200; [class.opacity-50]/[class.pointer-events-none]=isNavigating(); w-auto rail.
- **Correction** : Remove group-hover:icon-filled and group-hover:scale-110, and keep the existing surface-container-highest hover capsule. Replace transition-all with transition-[background-color,color] using the motion tokens. Drop the isNavigating opacity and pointer-events bindings, since the progress bar plus the sr-only status already signal loading. Rail width and tooltips are optional and out of scope.
- **Règle** : DESIGN.md Navigation: 'icône remplie seulement à l'état actif'. make-interfaces-feel-better: never transition: all, motion restraint on high-frequency hover.
- **Effort** : S · **Vérification** : adjusted, Code confirmed at main-layout.ts:179-200: group-hover:icon-filled and group-hover:scale-110 on inactive items, transition-all duration-200 on the pill and the icon, isNavigating-driven opacity-50 and pointer-events-none on rail and drawer items, and w-auto on the rail. The hover fill breaks DESIGN Navigation ('icône remplie seulement à l'état actif'). The fixed-width rail and the tooltip clean-up are taste choices with no rule or user impact behind them.


## Phase 3 — Mouvement et satisfaction


### 3.1

#### SHELL-SYSTEM-1 · P2 · Route View Transition is a raw UA crossfade (double exposure) and ignores prefers-reduced-motion

- **Écrans** : All top-level route changes (dashboard, budgets, templates, goals, net worth, settings) (both)
- **Observé** : Going from Tableau de bord to Mes budgets with the animation slowed to 10%, both pages are fully visible on top of each other for most of the 250ms: 'Mes budgets' prints over 'Tableau de bord', the orange hero shows through the month grid, and the header actions blend together. The CDP log shows only the browser's default -ua-view-transition-fade-in/out (250ms) plus a group animation. With prefers-reduced-motion: reduce emulated, the same crossfade and group animations still run.
- **Preuve** : .pul-401-captures/shell-system/vt-grid.png; CDP Animation.animationStarted log: -ua-view-transition-fade-out/fade-in 250ms, -ua-view-transition-group-anim-pulpe-page 250ms, still logged under emulated reduced motion
- **Code** : `frontend/projects/webapp/src/styles.scss:322-333`, `frontend/projects/webapp/src/app/core/core.ts:124`
- **Actuel** : main[data-testid=page-content] { view-transition-name: pulpe-page } and only root animations set to none; the page itself keeps the UA crossfade; no reduced-motion rule for ::view-transition-*.
- **Correction** : Same fade-through in the existing @supports block: ::view-transition-old(pulpe-page) fades out in about 90-120ms; ::view-transition-new(pulpe-page) fades in with a 4-8px rise, delayed by the out duration; ::view-transition-group(pulpe-page){animation:none}. Declare the two keyframes next to pulpe-fade-up. Until SHELL-SYSTEM-9 lands, use an existing easing token in place of --pulpe-ease-exit. Under @media (prefers-reduced-motion: reduce), set ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) to animation:none.
- **Règle** : DESIGN.md Do: respect prefers-reduced-motion. Navigation rule: 'seul le contenu principal participe à la View Transition'. impeccable animate: transitions preserve continuity, exit faster than entrance.
- **Effort** : S · **Vérification** : adjusted, Code confirmed: styles.scss:322-333 names main[data-testid=page-content] pulpe-page and only sets root old/new to animation:none, so pulpe-page keeps the UA 250ms crossfade. No prefers-reduced-motion rule for ::view-transition-* exists anywhere, and withViewTransitions (core.ts:124) does not skip on its own. Lowered to P2: the effect is a 250ms opacity crossfade that respects the DESIGN rule that only the main content takes part in the transition. Opacity-only fades are the least vestibular-sensitive motion, so this is polish, not a blocker. --pulpe-ease-exit does not exist yet (it depends on SHELL-SYSTEM-9).

#### NETWORTH-SETTINGS-4 · P2 · List-to-detail route transition is a muddy full-page crossfade that ignores reduced motion

- **Écrans** : /net-worth → /net-worth/:id, /settings → /settings/tags (both)
- **Observé** : At 0.1x speed, the default 250ms crossfade of the whole pulpe-page shows both pages on top of each other (« MoCompte courant », the hero under the history list, buttons overlapping), and it gives no sense of direction when drilling in. With prefers-reduced-motion: reduce, document.getAnimations() still lists ::view-transition-group/old/new(pulpe-page) at 250ms.
- **Preuve** : .pul-401-captures/networth-settings/12-route-nw-detail-t1.png; dev-browser with emulateMediaFeatures reduce: ["::view-transition-group(pulpe-page):250, ::view-transition-old(pulpe-page):250, ::view-transition-new(pulpe-page):250"]
- **Code** : `frontend/projects/webapp/src/styles.scss:322`, `frontend/projects/webapp/src/app/core/core.ts:124`
- **Actuel** : view-transition-name: pulpe-page with the browser default crossfade, and no reduced-motion override.
- **Correction** : Define an M3 'fade through': ::view-transition-old(pulpe-page) fades out in 90ms ease-out, and ::view-transition-new(pulpe-page) fades in plus translateY(8px)→0 over var(--pulpe-motion-base) var(--pulpe-ease-emphasized), delayed by 60ms so the two pages never mix. Add `@media (prefers-reduced-motion: reduce) { ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none; } }`. This is systemic (every route), but the drill-in here is where it reads worst.
- **Règle** : DESIGN.md: short, soft and disableable motion; animate.md: exits shorter than enters, no overlapping content
- **Effort** : S · **Vérification** : confirmed, styles.scss:322-333 leaves ::view-transition-*(pulpe-page) at the browser default. There is no prefers-reduced-motion block for view transitions, and withViewTransitions({skipInitialTransition}) does not check it. Best single home for the route-transition finding.

#### TEMPLATESGOALS-6 · P2 · Route transition is the browser default crossfade: old and new page titles ghost over each other

- **Écrans** : /savings-goals -> /savings-goals/:id, /budget-templates -> details (both)
- **Observé** : At 0.1x playback, 'Objectifs d'épargne' and 'Vacances Japon' render on top of each other mid-transition, and the goal cards show through the new stats. The 250ms default ease crossfade double-exposes two layouts with different structures. There is no spatial link between the clicked card and the detail header.
- **Preuve** : .pul-401-captures/templates-goals/motion/goal-route-strip.png
- **Code** : `frontend/projects/webapp/src/styles.scss:322-333`, `frontend/projects/webapp/src/app/core/core.ts:124`
- **Actuel** : main[data-testid=page-content] { view-transition-name: pulpe-page } and the UA default animation for ::view-transition-old/new(pulpe-page).
- **Correction** : Define an M3 'fade through': ::view-transition-old(pulpe-page) { animation: 90ms var(--pulpe-ease-standard) both pulpe-fade-out } and ::view-transition-new(pulpe-page) { animation: 210ms 90ms var(--pulpe-ease-emphasized) both pulpe-fade-rise } (opacity plus 8px translateY), with opacity only under prefers-reduced-motion. Optional focal moment for this zone: in withViewTransitions({ onViewTransitionCreated }), give the clicked card's title (template/goal) and the detail h1 a shared view-transition-name so the name glides into place. Shared with every zone's routes.
- **Règle** : Exit faster than enter; impeccable animate 'continuity: view transitions'; DESIGN 'seul le contenu principal participe à la View Transition'.
- **Effort** : M · **Vérification** : confirmed, The double exposure is visible in frame 2 of goal-route-strip.png, and the pulpe-page view transition is unstyled (styles.scss:322-333). It is the same root cause and fix as NETWORTH-SETTINGS-4, which also covers reduced motion.

#### ENTRY-6 · P3 · Route changes between entry pages are hard cuts, and the welcome stagger replays on every return

- **Écrans** : /welcome, /login, /signup, /forgot-password (both)
- **Observé** : At 10% playback, welcome -> login swaps instantly: the first frame already shows the full login card and the only animation recorded is the UA root group (250ms) with old/new set to none. Login <-> signup <-> forgot behave the same, so the card height jumps from one page to the next. Going back to welcome replays its full entrance: 7 children x 550ms with 60ms steps, about 910ms before the CTA stack settles, even for someone who just left it.
- **Preuve** : .pul-401-captures/entry/strip-route-welcome-login.png; CDP Animation.animationStarted on welcome->login: ['CSSTransition:transform:220','CSSTransition:background-size:220',...,'CSSAnimation:-ua-view-transition-group-anim-root:250']; CDP on login->welcome: 9 x 'pulpe-fade-up:550' + 'pulpe-pulse:2600'
- **Code** : `frontend/projects/webapp/src/styles.scss:321-332 (view-transition-name only on main[data-testid=page-content], root animation none)`, `frontend/projects/webapp/src/styles.scss:236-246 (.pulpe-welcome-stagger)`, `frontend/projects/webapp/src/app/core/core.ts:124 (withViewTransitions)`
- **Actuel** : View Transitions are on, but entry pages have no named element, so the browser has nothing to animate.
- **Correction** : Give the routed entry card `view-transition-name: pulpe-entry` (on `.pulpe-entry-shell > router-outlet + *`). The group then morphs the card size between pages, and a short `::view-transition-new(pulpe-entry)` fade+6px rise (200ms, --pulpe-ease-emphasized) with a faster old fade (150ms) completes it. Disable both under prefers-reduced-motion. Shorten the welcome stagger to 300ms / 40ms steps, or play it only on a full page load (skip when coming from another entry route).
- **Règle** : impeccable animate.md (continuity through navigation; exit faster than enter; Operate mode: keep routine transitions fast); make-interfaces-feel-better (skip entrance on repeat; stagger only infrequent entrances)
- **Effort** : S · **Vérification** : adjusted, Confirmed: entry pages have no view-transition-name and root old/new are set to animation:none, so moving between entry pages is a hard cut. .pulpe-welcome-stagger replays 7 x 550ms with 60ms steps on every visit. A hard cut between pages is not a rule violation (DESIGN only scopes the shell transition), so this is minor polish and P3. The proposed named element works if it stays unique per document.

#### budget-8 · P2 · Les transitions de continuité sont absentes ou brutes

- **Écrans** : route liste <-> détail, bascule Grille/Tableau, side sheet, détail plein écran mobile (both)
- **Observé** : Ralenti x0.1: (1) la View Transition de route garde le fondu par défaut du navigateur, les deux pages se superposent en double exposition. (2) Grille -> Tableau est une coupe sèche: le contenu change dès la première image, le keyframe ne va que de 0.82 à 1 d'opacité en 120ms. (3) Le side sheet entre en glissant (320ms) mais disparaît d'un coup à la fermeture. (4) Le dialogue plein écran mobile s'ouvre en fondu croisé avec la page derrière.
- **Preuve** : .pul-401-captures/budget/route-back-strip.png; .pul-401-captures/budget/toggle-to-table-0.png; .pul-401-captures/budget/panel-close-0.png; .pul-401-captures/budget/demo-mobile-detail-strip.png
- **Code** : `frontend/projects/webapp/src/styles.scss:322-333`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-items-container.ts:394-410`, `frontend/projects/webapp/src/styles.scss:505-533`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid.ts:80-92`
- **Actuel** : ::view-transition-*(pulpe-page) non stylé; keyframe budget-view-reveal from {opacity:.82}; side sheet: @keyframes pulpe-slide-in-right sans sortie; plein écran mobile: animation Material par défaut.
- **Correction** : Scope to (2) the view toggle fade, (3) the side sheet exit translateX(100%) in about 200ms, and (4) the mobile full-screen enter. Point (1) is handled by NETWORTH-SETTINGS-4.
- **Règle** : impeccable animate: les view transitions servent la continuité, 300-500ms pour les overlays, sortie plus rapide; DESIGN.md: seul le contenu principal participe à la View Transition
- **Effort** : M · **Vérification** : adjusted, (2) Confirmed: the budget-view-reveal keyframe runs from opacity .82 over 120ms (items-container.ts:394-403). (3) Confirmed: the side sheet has only an enter keyframe (styles.scss:521-533). (4) Plausible from the default Material config. (1) The route crossfade (styles.scss:322-333) is the same finding as NETWORTH-SETTINGS-4, so keep it there.


### 3.2

#### SHELL-SYSTEM-10 · P3 · No shared enter/leave motion for list items: inserts and removals snap in place app-wide

- **Écrans** : Dashboard lists, budget details grid/table, transactions, templates, goals (any @for list) (both)
- **Observé** : After adding an expense on the demo account, the sheet closes and the dashboard figures (8'760.49 to 8'718.49 CHF, Pointé 0 to 42 CHF) change instantly, with no cue showing what changed. In code there is no animate.enter or animate.leave in the whole app (0 uses across 116 @for blocks). The only enter animations are 2 legacy @angular/animations triggers in onboarding, which keep provideAnimationsAsync() and the deprecated animations package in the app.
- **Preuve** : .pul-401-captures/shell-system/m-grid5.png; grep: 0 occurrences of animate.enter/animate.leave; @angular/animations only in complete-profile-page.ts and onboarding-live-preview.ts
- **Code** : `frontend/projects/webapp/src/app/core/core.ts:109`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:9`, `frontend/projects/webapp/src/app/feature/complete-profile/components/onboarding-live-preview.ts:13`, `frontend/projects/webapp/src/styles.scss:225-244`
- **Actuel** : Only page-load stagger keyframes exist (pulpe-fade-up for the welcome page); list rows have no enter or leave state.
- **Correction** : Optional, after dashboard-3 and ENTRY-7: define the shared .pulpe-enter and .pulpe-leave classes (disabled under reduced motion) and apply them with animate.enter/animate.leave only to the lists where rows are added or removed in place (dashboard forecasts and recent transactions). Leave the onboarding migration to ENTRY-7.
- **Règle** : impeccable animate: motion makes state changes legible and preserves continuity. DESIGN.md: 'soin des transitions', short, soft and can be turned off.
- **Effort** : M · **Vérification** : adjusted, Accurate as a fact: the app has 0 animate.enter/animate.leave, and @angular/animations is used only in the 2 onboarding files. But this asks for a new app-wide capability across 116 @for blocks, not a fix for a broken rule. DESIGN does not require list enter/leave motion. The observed figure jump (hero totals updating) would not be fixed by row classes. The onboarding migration and the removal of provideAnimationsAsync are already ENTRY-7's scope, and the dashboard check-off collapse is dashboard-3's.

#### TEMPLATESGOALS-5 · P2 · No list enter/exit motion anywhere: created goals, templates and template lines pop in, deleted ones vanish, and the hero flips color instantly

- **Écrans** : /savings-goals, /budget-templates, /budget-templates/details/:id (both)
- **Observé** : At 0.2x playback, a newly created goal card appears fully formed at the end of the grid with no cue. A new template line appears instantly, and the hero jumps from green '0 CHF' to red '1'500 CHF' in one frame. Deleting a line removes the card and swaps to the empty state in one frame (only the snackbar animates). No component in the app uses animate.enter/animate.leave (grep returns 0), although Angular 22 ships them.
- **Preuve** : .pul-401-captures/templates-goals/motion/goal-create-save-strip.png; .pul-401-captures/templates-goals/motion/template-line-add-strip.png; .pul-401-captures/templates-goals/demo-template-after-delete-line-mobile.png; grep -rln 'animate.enter' frontend/projects/webapp/src/app -> no match
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/list/savings-goals-list-page.ts:88-90`, `frontend/projects/webapp/src/app/feature/budget-templates/components/template-list.ts:28`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-lines-grid.ts:59-69,94-104`, `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:139-181`
- **Actuel** : Plain @for blocks with no enter/leave. The hero background switches with [class.bg-primary-container]/[class.bg-error-container] and no transition.
- **Correction** : Add one global pair of keyframes (styles.scss): pulpe-item-enter (opacity 0 -> 1, translateY 8px -> 0, var(--pulpe-motion-base), var(--pulpe-ease-emphasized)) and pulpe-item-leave (opacity -> 0, scale .98, var(--pulpe-motion-fast), ease-standard), with reduced-motion falling back to opacity only. Apply them via animate.enter="pulpe-item-enter" / animate.leave="pulpe-item-leave" on pulpe-savings-goal-card, pulpe-template-card and pulpe-template-line-card. Since enter only runs on later inserts, the first render stays still. On the hero, add transition: background-color, color var(--pulpe-motion-base) var(--pulpe-ease-standard). Briefly highlighting the freshly created goal (a 1s outline-variant -> primary ring fade) would confirm where it went.
- **Règle** : impeccable animate: motion explains state change and continuity; make-interfaces-feel-better §6 subtle exits, exit faster than enter; reduced-motion keeps the opacity feedback.
- **Effort** : M · **Vérification** : confirmed, Plain @for loops with no enter or leave (animate.* returns 0 in grep). The template hero switches bg-primary-container and bg-error-container with no transition (template-detail.ts:140-142). Same systemic gap as budget-4 and NETWORTH-SETTINGS-3, on other screens.

#### NETWORTH-SETTINGS-3 · P2 · Net worth writes and collapse have no motion or success feedback

- **Écrans** : /net-worth (both)
- **Observé** : Adding the first asset (demo account) swaps the empty state for the full page in one frame: the hero, pills and new row just appear, and nothing is confirmed. Adding a debt makes the hero jump 4'000 → 1'000 and a whole sankey card plus a « Ce que je dois » section pop in. Collapsing a Type removes its rows instantly; only the chevron rotates. Success writes are silent: only refused writes show a snackbar.
- **Preuve** : .pul-401-captures/networth-settings/82-demo-empty.png; .pul-401-captures/networth-settings/84-demo-after-add-t1.png; .pul-401-captures/networth-settings/87-demo-with-debt.png
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-section.ts:123`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:116`, `frontend/projects/webapp/src/app/feature/net-worth/services/write-attempt.ts:27`
- **Actuel** : Plain @if/@for blocks with no enter/leave, and no highlight of the item that changed.
- **Correction** : Use Angular 22's native `animate.enter`/`animate.leave` (in @angular/core 22.2.6, not used anywhere in the app yet) on asset rows and on the section body. Enter: opacity 0→1 + translateY(6px) over var(--pulpe-motion-base) var(--pulpe-ease-standard). Leave: var(--pulpe-motion-fast). Collapse with a grid-template-rows 0fr→1fr transition instead of a hard @if. After a save, give the touched row a single 600ms background pulse (surface-container-high → transparent) as the static-plus-motion confirmation. All of it goes off under prefers-reduced-motion.
- **Règle** : DESIGN.md Overview: premium comes from the care of transitions; impeccable animate: state changes need feedback, exit faster than enter
- **Effort** : M · **Vérification** : confirmed, Plain @if and @for with no animate.*, as the grep shows, and write-attempt only snackbars refusals. Same systemic gap as budget-4 and TEMPLATESGOALS-5, on this zone's screens.


### 3.3

#### dashboard-3 · P2 · Check-off reward is thin and the list snaps instead of closing the gap

- **Écrans** : /dashboard unchecked forecasts (demo account) (both)
- **Observé** : Tapping the ring swaps the icon to a filled check instantly, with no scale or cross-fade. The row then holds, fades and slides 1rem right over 500ms and is removed with no height collapse, so the rows below and the 'N autres à pointer' line jump up by a full row (56px) in one frame. The row that backfills slot 5 pops in. The app already has a polished reward (pop, bloom, ring, mark) but it only targets mat-slide-toggle, so the dashboard, where pointing happens most, gets the weakest version.
- **Preuve** : .pul-401-captures/dashboard/demo-check-strip.png; .pul-401-captures/dashboard/demo-check-0.png; .pul-401-captures/dashboard/demo-check-final.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:242`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:200`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:395-418`, `frontend/projects/webapp/src/styles.scss:350-440`, `frontend/projects/webapp/src/app/ui/check-reward/check-reward.directive.ts:4`
- **Actuel** : Icon text swap radio_button_unchecked -> check_circle; @keyframes forecast-check-exit (hold 30%, then opacity 0 + translateX(1rem)) over 500ms; ghost removed on animationend; no enter animation; reward keyframes scoped to mat-slide-toggle.pulpe-check-reward
- **Correction** : (1) Keep both glyphs in the toggle and cross-fade them: scale 0.25->1, opacity 0->1, blur 4px->0, 200ms var(--pulpe-ease-standard). Add one bloom/ring pulse by generalising the existing pulpe-check-reward-bloom/ring keyframes to a host-agnostic .pulpe-check-reward class, so the directive also accepts a button. (2) Shorten the slide-out to about 250ms, then collapse the row with Angular 22 animate.leave on a wrapper (grid-template-rows 1fr->0fr, or height with interpolate-size, 200ms ease-standard) so siblings glide up. (3) animate.enter a 150ms fade on the backfilled row. Reduced motion: keep the glyph and colour change and the opacity collapse, drop the translate and scale.
- **Règle** : DESIGN.md Dashboard Check-off Row ('un check confirme localement la réussite'); skill: interruptible transitions, subtle exits, no layout jump; impeccable animate: acknowledge the action
- **Effort** : M · **Vérification** : confirmed, Code confirmed: the icon swaps text instantly (dashboard-unchecked-forecasts.ts:242), forecast-check-exit holds 30% then fades and slides over 500ms and the row is removed on animationend, with no height collapse (395-418). CheckRewardDirective only targets mat-slide-toggle[pulpeCheckReward]. DESIGN's Check-off Row asks for a local success confirmation. The proposal is consistent with the Angular 22 animate.leave API.

#### budget-4 · P1 · Les changements de liste n'ont aucun mouvement, et la récompense de pointage n'est jamais vue

- **Écrans** : /budget/:id détail (grille, tableau, mobile) (both)
- **Observé** : Compte démo, filtre par défaut À pointer: pointer « Épargne logement » retire la carte en moins de 100ms. Pas de sortie, les voisines sautent, et l'animation pulpe-check-reward branchée sur le toggle n'a pas le temps de jouer. Ajouter « Test audit » fait apparaître la carte d'un coup en fin de groupe, sans mise en évidence ni défilement jusqu'à elle. La suppression suit le même chemin. animate.enter / animate.leave ne sont utilisés nulle part dans l'app (Angular 22.2.6 les fournit).
- **Preuve** : .pul-401-captures/budget/demo-check2-compare.png; .pul-401-captures/budget/demo-check-strip.png; .pul-401-captures/budget/demo-add-1.png; grep -rn 'animate.enter\|animate.leave' frontend/projects/webapp/src/app -> 0 résultat
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-items-container.ts:260-330`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-items-container.ts:873`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-card.ts:226-250`, `frontend/projects/webapp/src/app/ui/check-reward`
- **Actuel** : Le filtre isShowingOnlyUnchecked recalcule la liste dès que le store passe la ligne à pointée; les @for de budget-grid / budget-table n'ont pas d'enter ni de leave.
- **Correction** : En mode À pointer, garder la ligne pointée environ 600ms (le temps que la récompense joue) avant de la filtrer. Ensuite animate.leave sur la carte ou la ligne: opacity 0 + translateY(4px) + scale(.98), 150ms en --pulpe-ease-standard, puis effondrement de la hauteur via grid-template-rows. animate.enter sur les nouvelles cartes: fade + translateY(8px), 220ms en --pulpe-ease-emphasized, avec un fond tonal bref et scrollIntoView({block:'nearest'}) si la carte est hors écran. Sous prefers-reduced-motion, opacité seule.
- **Règle** : impeccable animate: un retour qui confirme l'action reste lisible; la sortie est plus rapide que l'entrée. DESIGN.md: le premium vient du soin des transitions
- **Effort** : M · **Vérification** : confirmed, No animate.enter or animate.leave anywhere in app/ (grep returns 0, Angular core 22.2.6). budget-grid-card.ts:226-230 fires pulpeCheckReward from metadata.isPointed. The À pointer filter (items-container :275) removes the same item in the same change detection pass, so the reward cannot be seen. Not re-driven in the app because toggling writes to the shared seed account. The code path alone backs the claim.


### 3.4

#### dashboard-15 · P3 · 'Aller plus loin' opens with a jump, its chevron uses an undefined token, and the title is off-grid

- **Écrans** : /dashboard outlook disclosure (both)
- **Observé** : Opening the fold makes four tall cards appear in one frame (native <details>). The chevron transition references --pulpe-motion-standard, which is not defined anywhere (falls back to 200ms) and uses the generic 'ease'. The summary's 16px inner padding puts 'Aller plus loin' 12-16px to the right of every section title on the page (the px-1 header recipe).
- **Preuve** : .pul-401-captures/dashboard/d-light-lists.png; .pul-401-captures/dashboard/m-light-3.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:494-504`, `frontend/projects/webapp/src/app/feature/current-month/current-month.ts:545-549`, `frontend/projects/webapp/src/styles.scss:101-105`
- **Actuel** : transition: transform var(--pulpe-motion-standard, 200ms) ease; no content transition; .outlook-summary padding 14px 16px
- **Correction** : Behind @supports (interpolate-size: allow-keywords), give the outlook interpolate-size and transition ::details-content (block-size + content-visibility allow-discrete, opacity) over var(--pulpe-motion-slow) var(--pulpe-ease-standard). Fix the chevron to var(--pulpe-motion-base) var(--pulpe-ease-standard). Add margin-inline: -12px (or align the padding with px-1) so the summary text lines up with the section titles while the hover surface keeps its bleed.
- **Règle** : skill: interruptible transitions on state change; DESIGN.md tokens (--pulpe-motion-*); optical alignment
- **Effort** : S · **Vérification** : confirmed, Confirmed: current-month.ts:547 uses var(--pulpe-motion-standard, 200ms) ease, and --pulpe-motion-standard is not defined anywhere (only fast, base and slow exist). .outlook-summary has padding 14px 16px. The ::details-content transition is correctly behind @supports.

#### NETWORTH-SETTINGS-5 · P2 · Guide dialogs jump between steps, use local motion values, and the separated guide stacks over the form

- **Écrans** : /net-worth intro dialog, separated-accounts guide (from asset form) (desktop)
- **Observé** : The intro scene has no fixed height, so the dialog re-centers at every step (dialog top 159 → 208 → 218px). The separated guide jumps the same way (207 → 175). The step dots animate `width`. Both guides define their own `--ease: cubic-bezier(0.2,0.8,0.2,1)` and literal durations (0.3s to 0.8s, with delays up to 1.9s). The two shells differ: intro has dots bottom-left plus « Plus tard », the separated guide has dots top-left plus « Passer » and a lone « Suivant ». The separated guide opens on top of the asset form dialog, so the parent's title and « Annuler / Ajouter » frame it like a card inside a card.
- **Preuve** : .pul-401-captures/networth-settings/01-nw-desktop-initial.png; .pul-401-captures/networth-settings/02-intro-2.png; .pul-401-captures/networth-settings/03-intro-3.png; .pul-401-captures/networth-settings/94-dark-separated-guide.png; .pul-401-captures/networth-settings/95-dark-separated-guide-2.png
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-intro-dialog.ts:281`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-intro-dialog.ts:356`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-intro-dialog.ts:376`, `frontend/projects/webapp/src/app/feature/net-worth/components/separated-guide-dialog.ts:205`, `frontend/projects/webapp/src/app/feature/net-worth/components/separated-guide-dialog.ts:235`, `frontend/projects/webapp/src/app/feature/net-worth/components/asset-form-dialog.ts:319`
- **Actuel** : Each guide has its own shell, its own easing and dot styles, and a content-sized scene.
- **Correction** : When building the shared ui/ guide shell already decided on 2026-12-12 (Choices.md), give the scene a min-height equal to its tallest step so the panel never moves. Map --ease to var(--pulpe-ease-emphasized) and durations to --pulpe-motion-*. Animate the current dot with transform: scaleX() (or keep the width transition at 150ms, since it is tiny) instead of a 300ms width change. For the guide launched from the form, pass a darker backdropClass (or hide the parent panel while the guide is open) so it never reads as nested.
- **Règle** : Choices.md 2026-12-12 single guide shell; make-interfaces-feel-better: animate transform/opacity, not layout; DESIGN.md token layers
- **Effort** : M · **Vérification** : confirmed, Local --ease cubic-bezier(0.2,0.8,0.2,1), literal durations and width transitions on the dots (intro :361/:376, separated :205/:238). Matches the 2026-12-12 shared guide shell choice. The dialog-top jump measurements were not re-measured.


### 3.5

#### TEMPLATESGOALS-16 · P3 · Goal progress bar animates width over 700ms and has no first-view fill: the page's earned focal moment is missing

- **Écrans** : /savings-goals/:id (both)
- **Observé** : On arrival the two-layer bar is already at 55%. Its motion-safe:transition-[width] duration-700 only fires when values change (e.g. in the simulator), and then animates a layout property for 700ms, which feels slow for feedback.
- **Preuve** : .pul-401-captures/templates-goals/motion/goal-route-strip.png
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:233-263`
- **Actuel** : Absolute layers sized with [style.width.%] and motion-safe:transition-[width] motion-safe:duration-700.
- **Correction** : Draw the layers full width and scale them: transform: scaleX(var(--p)); transform-origin: left; transition: transform var(--pulpe-motion-slow) var(--pulpe-ease-emphasized). Add @starting-style { transform: scaleX(0) } so the bar fills once on first view (projected layer first, confirmed layer 80ms later). Under prefers-reduced-motion: no transform transition, final state shown. This is the one authored moment the goal page has earned.
- **Règle** : impeccable animate: one focal moment from the product; avoid animating layout properties; 150-300ms for state feedback.
- **Effort** : S · **Vérification** : confirmed, savings-goal-detail-page.ts:254-262: [style.width.%] with motion-safe:transition-[width] duration-700, so there is no first-view fill.

#### TEMPLATESGOALS-7 · P2 · Goal projection chart replays its draw animation after the page has settled

- **Écrans** : /savings-goals/:id (both)
- **Observé** : In the slowed route capture the chart is drawn complete (frames 2-4), then restarts from the left edge (frame 5) and redraws. That second sweep reads as a reload glitch.
- **Preuve** : .pul-401-captures/templates-goals/motion/goal-route-5.png; .pul-401-captures/templates-goals/motion/goal-route-strip.png
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.ts:165-200`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.config.ts:47`
- **Actuel** : chartOptions/chartData are computed from #theme() and #reducedMotion(), which are filled in after the first render. The new options object makes ng2-charts rebuild the chart and animate again (likely cause, not traced line by line).
- **Correction** : Do not render the canvas until the theme is resolved (or seed #theme synchronously from getComputedStyle in the constructor), and keep animation off for updates after the first: options.animation = firstDraw ? { duration: 400, easing: 'easeOutQuart' } : false, plus transitions.active.animation.duration = 0. Simulator draft changes should then tween points (Chart.js update('none') for theme changes only).
- **Règle** : Motion restraint: one authored moment, never a repeated entrance; no jank.
- **Effort** : S · **Vérification** : confirmed, #theme starts as null and is set in afterNextRender, and the canvas has no guard, so chartOptions and chartData are recomputed after the first draw. Frame 6 of goal-route-strip.png shows the line redrawn from the left after it was complete.


### 3.6

#### ENTRY-7 · P2 · Onboarding animations ignore reduced motion and rely on the deprecated @angular/animations

- **Écrans** : /complete-profile (both)
- **Observé** : With prefers-reduced-motion: reduce emulated, the step change still ran a 350ms WebAnimation (fadeInTranslate) and the live preview ran 280/320ms blockEnter/badgeEnter animations. The page trigger has no [@.disabled]. The preview's prefersReducedMotion signal starts at false and is only set in afterNextRender, so the first enter animations always play.
- **Preuve** : CDP under reduce: ['WebAnimation::350','CSSTransition:background-color:500','CSSTransition:color:500',...,'WebAnimation::280','WebAnimation::320','WebAnimation::280']; .pul-401-captures/entry/strip-cp-step1-to-2.png
- **Code** : `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:9,67-77,157,387`, `frontend/projects/webapp/src/app/feature/complete-profile/components/onboarding-live-preview.ts:13,25-55,61,208,222-231`
- **Actuel** : These two files are the only users of @angular/animations in the app (trigger/transition). Everything else uses CSS.
- **Correction** : Move to Angular's native `animate.enter="pulpe-step-in"` / `animate.leave` with CSS keyframes declared inside `@media (prefers-reduced-motion: no-preference)`, the same approach step-progress uses. The reduced-motion signal and [@.disabled] then become unnecessary. Afterwards, check whether provideAnimationsAsync in core.ts is still needed.
- **Règle** : DESIGN.md 'Do respect prefers-reduced-motion and keep final content visible without animation'; Overview 'Mouvement court, doux et désactivable'
- **Effort** : S · **Vérification** : confirmed, Code confirmed: complete-profile-page.ts:67-77 defines trigger('fadeInTranslate') with a 350ms animate and no [@.disabled]. onboarding-live-preview.ts:208 starts prefersReducedMotion at false and only sets it in afterNextRender (222-231), so the first enter animations always run. @angular/animations does not honour prefers-reduced-motion by itself. This breaks DESIGN's 'Do respecter prefers-reduced-motion'. These are the only 2 files using @angular/animations.


## Phase 4 — Cohérence des composants


### 4.1

#### NETWORTH-SETTINGS-2 · P2 · Amounts break the Stable Amount Rule: unit at full size, .00 forced, mixed precision in one card

- **Écrans** : /net-worth, /net-worth/:id (both)
- **Observé** : The hero prints « 35'000 CHF » with the unit at the same display size and weight as the number. The dashboard hero splits number and unit (unit title-large at 80%). Rows always print 2 decimals (« 29'000.00 CHF », « 4'000.00 CHF ») while the header of the same card prints « 35'000 CHF » and the pills print « 4'000 CHF ». The detail page hero shows « 500.00 CHF » in display-small with the same full-size unit.
- **Preuve** : .pul-401-captures/networth-settings/06-row-hover.png; .pul-401-captures/networth-settings/13-asset-detail.png; .pul-401-captures/networth-settings/89-sections-debt.png
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:144`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:166`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-asset-row.ts:112`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-asset-row.ts:122`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-section.ts:81`, `frontend/projects/webapp/src/app/feature/net-worth/detail/asset-detail-page.ts:168`, `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:103`, `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:763`
- **Actuel** : appCurrency with a fixed '1.2-2' on rows and '1.0-0' on totals, and the unit concatenated inside one string at the number's size.
- **Correction** : Reuse the dashboard-hero recipe. The digits use `hasCents(v) ? '1.2-2' : '1.0-0'` (dashboard-hero.ts:763), so a row shows « 29'000 CHF » but « 500.50 CHF ». The unit goes in its own span: text-title-large/opacity-80 on heroes, text-on-surface-variant at a smaller size on rows and pills. Factor this once into ui/ (an amount display used by both heroes) rather than per template.
- **Règle** : DESIGN.md Stable Amount Rule: tabular figures, unit at a secondary visual level, only the cents a state needs
- **Effort** : M · **Vérification** : confirmed, net-worth-page.ts:144/169/186 use '1.0-0'. asset-row.ts:112/122 use '1.2-2'. The unit is inlined at full size. dashboard-hero.ts:763 already has the hasCents recipe.

#### TEMPLATESGOALS-11 · P2 · Amount formatting is unstable: line cards lack tabular-nums and always show .00 while the hero and pills on the same page round to whole francs

- **Écrans** : /budget-templates/details/:id, goal deletion dialog (both)
- **Observé** : On one template page: hero '1'309 CHF' and pills '4'300 CHF' (no decimals), but every line card shows '800.00 CHF', '3'500.00 CHF'. The line-card amount computes font-variant-numeric: normal, so the large headline digits do not align from card to card. The goal deletion dialog mixes '1'800 CHF' tiles with '150.00 CHF' rows. The goal detail and timeline are consistent (1.0-2 + tabular-nums).
- **Preuve** : .pul-401-captures/templates-goals/template-detail-desktop-bottom.png; .pul-401-captures/templates-goals/goal-delete-dialog-desktop.png; computed line-card amount: font-variant-numeric normal
- **Code** : `frontend/projects/webapp/src/app/pattern/financial-line-card/financial-line-card.ts:52`, `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:161`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-deletion-dialog/goal-deletion-dialog.html`
- **Actuel** : FinancialLineCard amount: text-headline-medium font-bold without tabular-nums, default 2-decimal format. Hero: '1.0-0'.
- **Correction** : Add tabular-nums to the FinancialLineCard amount (shared pattern: this fixes every screen that uses it). Adopt one digits policy for template and goal amounts: appCurrency '1.0-2' everywhere (cents only when non-zero, which also respects the 'never round a non-zero remainder to 0' rule), including the hero and the deletion-dialog rows. Render the currency unit at a smaller secondary size as the pills do.
- **Règle** : Stable Amount Rule (tabular figures, unit secondary, needed precision only).
- **Effort** : S · **Vérification** : confirmed, financial-line-card.ts:52-55 has text-headline-medium font-bold with no tabular-nums and '1.2-2'. The template hero uses '1.0-0' (template-detail.ts:161), which can also round a non-zero balance to 0, against the Stable Amount Rule.

#### budget-7 · P2 · Précision et unité des montants incohérentes dans la zone

- **Écrans** : /budget/:id grille, hors prévisions, tableau, side sheet, recherche (both)
- **Observé** : Sur la même page: « 800 CHF » (prévisions, '1.0-2'), « 3'570.00 CHF » (hors prévisions, '1.2-2'), « Prévu 800.00 / Disponible 800 » côte à côte dans le panneau. Dans les cartes et le tableau, « CHF » a la même taille et la même graisse que le nombre, alors que le hero et les pills le passent en secondaire. Sur mobile, « 6'500.00 CHF » passe sur deux lignes dans les stats du panneau.
- **Preuve** : .pul-401-captures/budget/details-desktop-grid-4.png; .pul-401-captures/budget/panel-open-final.png; .pul-401-captures/budget/demo-mobile-detail-strip.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid.ts:390`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-card.ts:161`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-detail-panel.ts:326-364`, `frontend/projects/webapp/src/app/pattern/financial-line-card/financial-line-card.ts:55`
- **Actuel** : Format digitsInfo choisi au cas par cas, unité intégrée à la chaîne de appCurrency.
- **Correction** : Une seule règle de précision pour la zone ('1.0-2': décimales seulement si non nulles, comme Stable Amount le demande), appliquée aux transactions, au panneau et à la recherche. Rendre l'unité avec le composant existant ui/currency-suffix (petite, on-surface-variant) sur les montants dominants des cartes, et whitespace-nowrap sur montant + unité.
- **Règle** : DESIGN.md Stable Amount Rule (unité à un niveau visuel secondaire); Do: aligner les montants avec des chiffres tabulaires et des unités discrètes
- **Effort** : M · **Vérification** : confirmed, Mixed digitsInfo verified: budget-grid.ts:390 and FinancialLineCard :55 use '1.2-2', grid card :161 uses '1.0-2', detail-panel.ts:326 '1.2-2' next to :364 '1.0-2'. The unit is inlined in appCurrency at full size, while ui/currency-suffix exists. Overlaps budget-6 on precision only.

#### budget-6 · P2 · Une même prévision change de chiffre, de libellé et de style selon le viewport

- **Écrans** : /budget/:id grille desktop, /budget/:id cartes mobiles, side sheet détail (both)
- **Observé** : Freelance: la carte desktop affiche « à recevoir 800 CHF » (le reste, libellé au-dessus, barre segmentée). La carte mobile affiche « 800.00 CHF prévu » (le prévu, libellé en dessous, pas de barre). Le side sheet affiche « Prévu 800.00 CHF » et « Disponible 800 CHF ». Une ligne pointée est barrée sur mobile, pas sur desktop. Le menu est more_vert sur desktop, more_horiz sur mobile et dans le panneau. Le libellé « À pointer » est à droite du toggle sur la carte, à gauche dans le panneau.
- **Preuve** : .pul-401-captures/budget/details-desktop-grid-1.png; .pul-401-captures/budget/details-mobile-strip-a.png; .pul-401-captures/budget/panel-open-final.png; .pul-401-captures/budget/demo-mobile-detail-strip.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-card.ts:152-162`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-mobile-card.ts:76`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-mobile-card.ts:111`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-mobile-card.ts:134-146`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-detail-panel.ts:241`, `frontend/projects/webapp/src/app/pattern/financial-line-card/financial-line-card.ts:37-55`
- **Actuel** : Desktop: BudgetGridCard maison. Mobile: FinancialLineCard (pattern canonique). Panneau: sa propre mise en page.
- **Correction** : Align the label and metric: without transactions, show the planned amount everywhere, or the remainder everywhere. Use one precision ('1.0-2'), one menu icon and one checked style on both viewports. Moving desktop onto FinancialLineCard with a progress slot is the long-term option (effort M to L).
- **Règle** : DESIGN.md Cards: FinancialLineCard est la carte canonique; impeccable operate: un même composant n'a pas deux apparences
- **Effort** : M · **Vérification** : adjusted, Real, but overstated. Desktop BudgetGridCard shows the remainder ('à recevoir', '1.0-2', label above, segmented bar). Mobile FinancialLineCard shows 'prévu' with '1.2-2' when there are no transactions (mobile-card.ts:146). The menu is more_horiz on mobile and in the panel, more_vert on desktop. Strike-through only on mobile (:76). Without transactions the value is the same (800 vs 800.00), so the number does not really change: label, precision and layout do. This is a consistency issue, not a P1 defect.


### 4.2

#### dashboard-11 · P2 · Hand-rolled error/empty blocks with upscaled icons instead of StateCard; tall empty projection card

- **Écrans** : /dashboard Aller plus loin: projection, next month, history, savings, /dashboard forecasts all-done state, reconcile compare step (both)
- **Observé** : Four cards build their own error block (64px bg-error-container disc, title, text, button), and the icons inside these blocks and in the 'Tout est à jour' state are enlarged with Tailwind scale-150 (a 24px glyph blown up to 36px, soft and heavier than its neighbours). The projection empty state is a 300px-tall card holding only a heading and a sentence, with no icon and no action, right above the next-month empty card that has both. On a phone it costs almost a full screen.
- **Preuve** : .pul-401-captures/dashboard/d-light-outlook1.png; .pul-401-captures/dashboard/m-light-3.png; .pul-401-captures/dashboard/m-light-4.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-next-month.ts:76-78`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-next-month.ts:127`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-future-projection-chart.ts:68`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-future-projection-chart.ts:86-88`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-history-chart.ts:83-85`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-savings-summary.ts:104`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:362`, `frontend/projects/webapp/src/app/pattern/reconcile-accounts/reconcile-compare-step.ts:345`
- **Actuel** : Inline <div class="w-16 h-16 rounded-full bg-error-container ..."><mat-icon class="scale-150">...; projection wrapper min-h-[300px] also in the empty branch
- **Correction** : Render the error branches with <pulpe-state-card variant="error" [compact]="true" actionLabel="Réessayer" (action)="retry.emit()">, which already exists. Size the remaining large icons with font-size/width/height 36px (or a mat-icon size utility) instead of transform scale. Apply min-h-[300px] only when the chart renders; the empty branch becomes a compact StateCard with the same icon disc as next-month, or folds into one 'no future budgets' message shared with the next-month card.
- **Règle** : DESIGN.md Cards: StateCard covers empty, loading and error states; Don't: never recreate an empty state that already exists in app/ui
- **Effort** : M · **Vérification** : confirmed, Code confirmed: 7 scale-150 icon uses; the projection wrapper keeps min-h-[300px] in its empty branch (dashboard-future-projection-chart.ts:68); the hand-built error discs duplicate StateCard, which has variant, compact, actionLabel and an action output. This breaks DESIGN's 'Don't recreate an empty state'. Note that StateCard's title input is required, so each error branch needs a title.

#### budget-14 · P2 · États vide, chargement et erreur faits à la main plutôt que StateCard / squelettes

- **Écrans** : /budget liste, /budget/:id recherche sans résultat, tout pointé, erreur détail, années futures (both)
- **Observé** : La recherche sans résultat affiche une seule ligne « Aucune prévision trouvée », sans action pour effacer. « Tout pointé » est un bloc maison icône + textes. L'erreur du détail est un mat-card rouge. Liste et détail chargent avec un spinner unicode centré, le passage du spinner au contenu se fait en coupe sèche. Chaque année de 2027 à 2033 montre 12 tuiles « Créer » identiques. La feature budget n'importe jamais StateCard.
- **Preuve** : .pul-401-captures/budget/search-empty.png; .pul-401-captures/budget/list-desktop-2027.png; grep -rln pulpe-state-card feature/budget -> 0 résultat
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-items-container.ts:262-292`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:2-19`, `frontend/projects/webapp/src/app/feature/budget/budget-list/budget-list-page.ts:139`, `frontend/projects/webapp/src/app/ui/state-card/state-card.ts`, `frontend/projects/webapp/src/app/ui/calendar/year-calendar.ts:46`
- **Actuel** : Textes et blocs locaux, pulpe-base-loading (ngx-unicode-spinners), pas de squelette.
- **Correction** : StateCard for the detail page's no-result state (Effacer la recherche), all-checked state (Tout afficher) and load error (Réessayer), as budget-error.ts already does on the list. Skeletons and the future-year empty state are optional follow-ups.
- **Règle** : DESIGN.md Cards: StateCard réunit vide, chargement et erreur; impeccable operate: squelettes plutôt que spinners, états vides qui enseignent
- **Effort** : M · **Vérification** : adjusted, The local blocks are real: no-result text and the all-checked block (items-container.ts:262-292), the red mat-card error (details-page.html:9-18), pulpe-base-loading. But 'la feature budget n'importe jamais StateCard' is false: budget-grid.ts, budget-list/ui/budget-error.ts, search-transactions-dialog and tag-history-dialog use it. Only the detail page and items container bypass it.

#### NETWORTH-SETTINGS-9 · P2 · Empty states have no dominant action and no visual anchor

- **Écrans** : /net-worth (empty), /settings/connections (no connection) (both)
- **Observé** : On an empty net worth, the header hides « Ajouter » and the only way in is the outlined « Ajouter mon premier compte » in a bare StateCard: no icon, three lines of centered text, and the rest of the canvas empty. Connections shows « Aucun assistant branché » as a plain grey bar, with no icon or explanation, wider (1024px) than the setup card under it (768px).
- **Preuve** : .pul-401-captures/networth-settings/82-demo-empty.png; .pul-401-captures/networth-settings/60-connections.png
- **Code** : `frontend/projects/webapp/src/app/ui/state-card/state-card.ts:48`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:116`, `frontend/projects/webapp/src/app/feature/settings/connections/connections.ts:88`
- **Actuel** : StateCard always renders its action as matButton="outlined" and has no icon slot for the empty variant. Connections bypasses StateCard.
- **Correction** : On the empty net worth page, project a filled 'Ajouter mon premier compte' (with an icon) into pulpe-state-card the way template-empty-state does. Render connections' empty state as a StateCard at the setup card's width.
- **Règle** : DESIGN.md One Primary Action Rule and StateCard (title, explanation, at most one action)
- **Effort** : S · **Vérification** : adjusted, Confirmed that StateCard's action is outlined only (state-card.ts:48) and that connections.ts:88 renders a plain <p>. But StateCard already accepts a projected custom action: template-empty-state.ts projects a filled button into it. A new actionAppearance input is not needed.

#### ENTRY-11 · P2 · Weak or dead-end entry states: mcp no-request, forgot success, reset invalid, legal

- **Écrans** : /mcp-consent, /forgot-password (success), /reset-password (invalid/oauth), /legal/cgu, /legal/confidentialite (both)
- **Observé** : mcp-consent without a pending request shows only a red ErrorAlert inside an empty card: no title, no way out. Forgot success keeps the title 'Mot de passe oublié', shows a 24px ink icon, and offers 'Retour à la connexion' twice (top back link and bottom text button). Reset-invalid and the OAuth-only block use a red icon. The OAuth-only state is informational, not an error. Legal pages have no back navigation and no brand, run about 110 characters per line at 1440 (max-w-4xl), and carry `prose prose-lg` classes that do nothing because no typography plugin is installed.
- **Preuve** : .pul-401-captures/entry/m-light-mcp-consent.png; .pul-401-captures/entry/d-light-forgot-success.png; .pul-401-captures/entry/d-light-reset.png; .pul-401-captures/entry/d-light-legal-cgu.png; .pul-401-captures/entry/m-light-legal-confidentialite.png
- **Code** : `frontend/projects/webapp/src/app/feature/auth/mcp-consent/mcp-consent.ts:199-200`, `frontend/projects/webapp/src/app/feature/auth/forgot-password/forgot-password.ts:46-49,113-131`, `frontend/projects/webapp/src/app/feature/auth/reset-password/reset-password.ts:54-90`, `frontend/projects/webapp/src/app/feature/legal/components/terms-of-service.ts:13-15`, `frontend/projects/webapp/src/app/feature/legal/components/privacy-policy.ts:14-15`
- **Actuel** : Each state is hand-built. ui/state-card (title, message, at most one action) exists but is not used here.
- **Correction** : Use pulpe-state-card, or the entry header from ENTRY-4 plus one action, for: mcp no-request (title + 'Retour à l'accueil'), forgot success (title 'Vérifie tes emails', primary-tinted icon, a single back action), reset invalid (neutral or tertiary icon, red only if it is a real error) and OAuth-only (tertiary info icon, not red). Legal: add a back link and the logo at the top, max-w-[65ch], Manrope 700 headings, and drop the dead prose classes.
- **Règle** : DESIGN.md StateCard ('états vide, chargement et erreur avec un titre, une explication et au plus une action'); Rare Red Rule; craft-floor Type (65-75ch measure) and Copy (errors name the recovery)
- **Effort** : M · **Vérification** : confirmed, Code confirmed: mcp-consent.ts:199-200 renders only pulpe-error-alert when there is no request (no title, no exit); forgot-password shows a top back button (44-49) and a second 'backToLogin' button in the success state (113-131), plus the 24px ink icon from ENTRY-3; the legal pages use prose prose-lg while no typography plugin is installed. StateCard (title required, message, actionLabel, action) exists and fits.

#### ENTRY-13 · P3 · Mixed loading idioms, including a braille unicode spinner

- **Écrans** : /enter-vault-code, /mcp-consent, /reset-password, /complete-profile (both)
- **Observé** : PIN verification and MCP consent show an ngx-unicode-spinners 'braille' glyph spinner. Reset-password uses a 40px mat-spinner, CTAs use the loading-button indicator, and complete-profile pulses its loading text with animate-pulse. That is four different 'please wait' languages within one flow.
- **Preuve** : source read: enter-vault-code.ts:146-151, mcp-consent.ts:180,203-205 (braille spinner); reset-password.ts:48 (mat-spinner); complete-profile-page.ts:99-103 (animate-pulse)
- **Code** : `frontend/projects/webapp/src/app/feature/auth/enter-vault-code/enter-vault-code.ts:17,144-152`, `frontend/projects/webapp/src/app/feature/auth/mcp-consent/mcp-consent.ts:15,180,203`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:99-103`
- **Actuel** : A third-party unicode spinner sits next to Material spinners.
- **Correction** : Keep the braille loader as the house idiom. Make the full-area waits (enter-vault verification, mcp-consent, reset-password, complete-profile loading) use the shared ui/loading component instead of direct ngx-unicode-spinners, mat-spinner or animate-pulse, and keep pulpe-loading-button for CTA waits.
- **Règle** : craft-floor (no unicode glyphs standing in for an icon system); DESIGN.md 'Don't recreate a loading button already in app/ui'
- **Effort** : S · **Vérification** : adjusted, The braille spinner is a deliberate house choice, not a stray: commit 71a56cbbf 'feat(loading): replace Material spinner with unicode braille spinner' moved ui/loading/base-loading.ts and the splash screen in index.html to ngx-unicode-spinners. The shared loader is used about 36 times. Removing the dependency would reverse that decision. The real inconsistency runs the other way: enter-vault and mcp-consent call ngx-unicode-spinners directly instead of the shared ui/loading component, reset-password uses a raw mat-spinner, and complete-profile pulses its text with animate-pulse.


### 4.3

#### dashboard-16 · P3 · Section header recipe copied in six components; the savings variant drifts

- **Écrans** : /dashboard all cards (both)
- **Observé** : Each card repeats the same header markup inline (40px disc, title-medium bold, subtitle, text action, the max-[360px] wrap rule). The savings card tints its disc green while the other five are neutral surface-container-high, which makes one header look like a state.
- **Preuve** : .pul-401-captures/dashboard/d-light-outlook2.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:66-80`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-recent-transactions.ts:54`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-savings-summary.ts:37-41`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-next-month.ts`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-future-projection-chart.ts:51-61`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-history-chart.ts`
- **Actuel** : Duplicated inline Tailwind header blocks; bg-financial-savings/10 text-financial-savings on one disc
- **Correction** : Extract a ui/section-header component (icon, title, subtitle slot, action slot, built-in narrow-width wrap) and use it in the six cards. Keep the disc neutral everywhere, or make a tint an explicit input used consistently.
- **Règle** : DESIGN.md: never recreate a component already in app/ui; skill: same component should look the same across screens
- **Effort** : M · **Vérification** : confirmed, Header markup is repeated across the dashboard cards, and the savings disc uses bg-financial-savings/10 while the others are neutral. Extracting a header component is a maintainability gain, rated P3. A tint on that one disc is minor.

#### NETWORTH-SETTINGS-7 · P2 · Same 'card of rows' built three ways; settings rows, padding and helper texts drift

- **Écrans** : /settings, /settings/tags, /settings/connections, /net-worth (both)
- **Observé** : Settings cards have 24px inner padding (Préférences, Sécurité) or 20px (Organisation links, Diagnostic, Compte). Measured paddingLeft is 24/20/20/24/20/20, so content edges sit at x=461 vs 457 and the trailing controls end at 1163 vs 1167. Row roles differ: Sécurité rows use h3 title-small 14/500 + body-medium, the Compte row uses title-medium 16 + body-small, Organisation uses title-medium + body-small. Helper texts start at three x positions (pay-day hint 481, default account hint 477, language hint 461). The Diagnostic card stretches to its left column's height (132px for one switch line). The tags list adds border + dividers, while net worth sections and the sankey are tonal with no border. The same switch row is label-left/switch-right in settings but switch-left/label-right in the asset form.
- **Preuve** : .pul-401-captures/networth-settings/30-settings.png; .pul-401-captures/networth-settings/31-settings-s1.png; .pul-401-captures/networth-settings/31-settings-s2.png; .pul-401-captures/networth-settings/50-tags.png; .pul-401-captures/networth-settings/08-asset-form-add.png; grep: 12x 'rounded-2xl bg-surface-container-low', 8x 'rounded-2xl border border-outline-variant' in feature/
- **Code** : `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:104`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:264`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:292`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:356`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:457`, `frontend/projects/webapp/src/app/feature/settings/settings-page.ts:489`, `frontend/projects/webapp/src/app/feature/settings/tags-settings-page.ts:78`, `frontend/projects/webapp/src/app/feature/net-worth/components/asset-form-dialog.ts:287`
- **Actuel** : Each section hand-writes its own Tailwind card recipe (rounded-2xl + optional border + p-5/p-6) and row markup. DESIGN.md's content-card component has no implementation, and the --pulpe-surface-radius-panel / --pulpe-surface-border-subtle tokens go unused here.
- **Correction** : Add one global `.pulpe-content-card` (radius var(--pulpe-surface-radius-panel), surface-container-low, 24px padding on sm+ and 16px on mobile, border only where it carries structure). Add one settings row pattern in pattern/: title-small 600 + body-medium on-surface-variant + a trailing action or switch, used by every settings section and by the asset form's « Compter dans mon budget » row. Move the language hint into pulpe-language-selector as a mat-hint. Add `self-start` on the section cards so a one-row card does not stretch.
- **Règle** : DESIGN.md Cards (outlined or tonal, one recipe), Tonal-First Rule, impeccable polish: same role, same typography
- **Effort** : M · **Vérification** : confirmed, Hand-written card recipes with p-5 and p-6 across the settings sections. The tokens exist but go unused. The measurements come from the evidence.

#### TEMPLATESGOALS-8 · P2 · Template and goal link-cards are copy-pasted, use the 12px M3 default instead of the 16px panel radius, and hover wipes the default/completed tint

- **Écrans** : /budget-templates, /savings-goals (both)
- **Observé** : The two list cards share the same structure and about 60 lines of identical CSS (color-mix background, hover translateY(-1px), arrow nudge, focus ring, reduced-motion block). The computed mat-card radius is 12px while DESIGN's panel is 16px. On hover, the green-tinted 'Par défaut' / 'Atteint' card turns grey (surface-container-low), so its identity flickers away under the pointer. Status pills are built three ways: a span rounded-full ('Par défaut', 'Atteint'), a forced-height mat-chip with an 8px corner ('Actif' on the detail page), and an outlined mat-chip ('Mensuel').
- **Preuve** : .pul-401-captures/templates-goals/templates-list-hover.png; .pul-401-captures/templates-goals/demo-goals-list.png; .pul-401-captures/templates-goals/goal-detail-desktop-light-0.png; computed mat-card border-radius: 12px
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/components/template-card.ts:28-53,89-146`, `frontend/projects/webapp/src/app/feature/savings-goals/components/savings-goal-card.ts:36-60,143-200`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:166-171`, `frontend/projects/webapp/src/app/styles/_cards.scss`
- **Actuel** : Two feature-local copies of the card styling. Default appearance=outlined (corner-medium 12px). Hover sets background: var(--mat-sys-surface-container-low) for every variant.
- **Correction** : Extract one pattern component (pattern/link-card: icon slot, optional status pill, title, meta slot, 'open' row) or at least a global .pulpe-link-card in styles/_cards.scss. Inside it, @include mat.card-overrides((outlined-container-shape: var(--pulpe-surface-radius-panel))). Hover adds a state layer on top of the card's own tint (background-image: linear-gradient(color-mix(in srgb, var(--mat-sys-on-surface) 6%, transparent) 0 0)) instead of replacing it. Add a small ui/status-pill (full capsule, label-small, tones: primary / neutral) and use it for 'Par défaut', 'Atteint', 'En pause' and the detail 'Actif'.
- **Règle** : DESIGN 'Don't recreate a chip/state already in app/ui'; Shapes (panel 16px); state layers over tonal surfaces.
- **Effort** : M · **Vérification** : confirmed, template-card.ts and savings-goal-card.ts both use appearance='outlined' (12px M3), with duplicated color-mix and translateY(-1px) CSS. The hover sets background: surface-container-low for every variant (:121, :175), which wipes the tint.

#### NETWORTH-SETTINGS-1 · P2 · Empty component hosts triple the gap above « Ce que j'ai »

- **Écrans** : /net-worth (both)
- **Observé** : There is a 68px gap between the gross/debts pills and the « Ce que j'ai » heading, where the page uses 24px everywhere else. Measured: pills end at y=476, the empty pulpe-net-worth-fx-notes host sits at 496 (h 0, display:flex), the empty pulpe-net-worth-sankey host at 520 (h 0), and the h2 at 544. Each empty host still takes a flex gap. On mobile the hole is about 72px.
- **Preuve** : .pul-401-captures/networth-settings/04-nw-desktop.png; .pul-401-captures/networth-settings/21b-m-nw-full.png; dev-browser getBoundingClientRect: fx-notes top 496 h0, sankey top 520 h0, own-title top 544
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:128`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:193`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:218`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-fx-notes.ts:48`
- **Actuel** : <pulpe-net-worth-fx-notes> and <pulpe-net-worth-sankey> are always rendered inside flex columns with gap-5/gap-6, even when their own @if renders nothing.
- **Correction** : Give both hosts `:host:empty { display: none; }` (Angular's @if anchor is a comment, which :empty ignores), or move their visibility condition up into the parent @if. The section rhythm then goes back to 24px (--pulpe-section-gap-md).
- **Règle** : DESIGN.md Layout: section spacing follows 16/24/32 with one rhythm
- **Effort** : S · **Vérification** : confirmed, Both hosts always render inside gap-5 and gap-6 flex columns, and fx-notes has :host display:flex. The getBoundingClientRect evidence shows zero-height hosts taking gaps. :host:empty works because Angular @if anchors are comments.


### 4.4

#### TEMPLATESGOALS-3 · P1 · Filled red 'Supprimer' is the dominant header action on both detail pages, and leads to a dead end for templates in use

- **Écrans** : /budget-templates/details/:id, /savings-goals/:id (both)
- **Observé** : Both detail pages put a filled warn 'Supprimer' top-right, the heaviest element after the hero. On the template page it competes with the extended FAB 'Ajouter une prévision'. On an empty template there are three filled CTAs at once (red Supprimer, the empty-state 'Ajouter une prévision', the FAB). For the default template, clicking it only opens 'Suppression impossible ... utilisé dans 24 budget(s)'. On the goal page it breaks the page's own rule (RG-002, comment at savings-goal-detail-page.ts:1369-1370: 'No amber, no red anywhere on this page'). In dark mode it becomes a pastel-pink filled pill that still draws the eye first.
- **Preuve** : .pul-401-captures/templates-goals/template-detail-desktop-light.png; .pul-401-captures/templates-goals/template-delete-dialog-desktop.png; .pul-401-captures/templates-goals/demo-template-empty-detail.png; .pul-401-captures/templates-goals/goal-detail-desktop-light-0.png; .pul-401-captures/templates-goals/template-detail-desktop-dark.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:106-128`, `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:217-226`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-empty-state.ts:17-25`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:104-127`
- **Actuel** : matButton="filled" class="warn-theme" with a delete icon on desktop, and a red matIconButton on mobile, in the page header of both detail pages.
- **Correction** : Move delete into a header overflow menu (matIconButton more_vert -> mat-menu, delete item with class warn-theme, as template-line-card.ts:41-58 already does), or at most matButton (text) in on-surface-variant. Keep red only for the confirm button inside the deletion dialog. For templates, load usage up front (the usage-dialog service already fetches it) and show the item disabled with a one-line reason instead of a red CTA that ends in 'impossible'. On an empty template, hide the FAB while the empty state shows its own CTA, or make that CTA tonal.
- **Règle** : One Primary Action Rule; Rare Red Rule; RG-002 (docs/SAVINGS.md §7: savings never amber or red).
- **Effort** : M · **Vérification** : confirmed, matButton='filled' class='warn-theme' Supprimer in the header of both pages (template-detail.ts:106-128, savings-goal-detail-page.ts:104-127). template-empty-state.ts:17-25 projects a second filled CTA next to the FAB. docs/SAVINGS.md §7: red 'n'a aucune place sur une page d'épargne'. Breaks the One Primary Action Rule.


### 4.5

#### dashboard-2 · P2 · Add-transaction form mixes field styles; form field shapes differ between dialogs

- **Écrans** : add-transaction dialog (desktop), add-transaction bottom sheet (mobile), reconcile dialog (both)
- **Observé** : In the main flow of the page, Montant, Description and Tags are outlined fields while 'Nature' is a filled (grey tinted, underline) select, so one field looks like it comes from another form. The reconcile dialog meanwhile rounds its outlined fields to 12px, while every other form keeps Material's 4px. The same input has two shapes depending on the dialog.
- **Preuve** : .pul-401-captures/dashboard/dlg-open-final.png; .pul-401-captures/dashboard/m-sheet-open.png; .pul-401-captures/dashboard/rec-dialog.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/add-transaction-form.ts:153`, `frontend/projects/webapp/src/app/styles/_reconcile-dialog.scss:6-10`
- **Actuel** : <mat-form-field class="w-full" subscriptSizing="dynamic"> (no appearance -> fill) for Nature; .pulpe-reconcile-dialog { mat.form-field-overrides((outlined-container-shape: 12px)) }
- **Correction** : Add appearance="outline" to the Nature field. Optionally provide MAT_FORM_FIELD_DEFAULT_OPTIONS { appearance: 'outline' } in core so no field can fall back to fill (subscriptSizing should stay per field, see ENTRY-9). Leave the reconcile 12px shape to a separate design decision.
- **Règle** : DESIGN.md Inputs: 'Les formulaires structurés utilisent mat-form-field outlined'; skill: same component should not look different across screens
- **Effort** : S · **Vérification** : adjusted, Confirmed: add-transaction-form.ts:153 'Nature' mat-form-field has no appearance, so it falls back to Material's default fill, while the other fields are outlined (87 explicit outline uses app-wide). This breaks DESIGN Inputs ('mat-form-field outlined'). The reconcile 12px shape is a documented choice (_reconcile-dialog.scss comment: 'rounder amount fields'), so it should not be treated as the same defect. Lowered to P2: a visual inconsistency inside one form.

#### budget-12 · P2 · Trois styles de champ de recherche dans la zone

- **Écrans** : /budget/:id, Créer un budget, Planifier des budgets, Rechercher dans tes budgets (both)
- **Observé** : Le détail utilise la capsule pulpe-search-bar (56px, surface-container-high). « Rechercher un modèle » (créer et planifier) est un rectangle outlined avec icône en préfixe, sans label. La recherche globale est un mat-form-field outlined avec un label flottant « Rechercher ».
- **Preuve** : .pul-401-captures/budget/search-empty.png; .pul-401-captures/budget/create-budget-dialog.png; .pul-401-captures/budget/search-dialog.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-list/create-budget/templates-list.ts:44-84`, `frontend/projects/webapp/src/app/feature/budget/budget-list/search-transactions-dialog/search-transactions-dialog.ts:87`, `frontend/projects/webapp/src/app/ui/search-bar`
- **Actuel** : mat-form-field outlined + matPrefix recréés dans deux dialogues.
- **Correction** : Utiliser pulpe-search-bar dans templates-list et dans le dialogue de recherche (placeholder et aria-label propres à chaque cas), et garder l'outlined pour les formulaires structurés.
- **Règle** : DESIGN.md Inputs: la recherche rapide est une capsule de 56px sur surface-container-high; Don't recréer un composant présent dans app/ui
- **Effort** : S · **Vérification** : confirmed, templates-list.ts:44-50 is a mat-form-field with matPrefix search and a clear suffix. The search dialog uses an outlined field with a label. ui/search-bar exists (placeholder input, value model). DESIGN Inputs: quick search is a 56px capsule. Moving templates-list off its FormControl onto the value model is a small adaptation.

#### dashboard-12 · P3 · Desktop amount input shows native number spinners

- **Écrans** : add-transaction dialog (desktop) (desktop)
- **Observé** : The 'Montant' field shows the browser's up/down spinner next to the CHF suffix, a native artefact that no other field shows and that crowds the currency selector. ui/currency-input already hides it; the shared amount-input used here does not.
- **Preuve** : .pul-401-captures/dashboard/dlg-open-final.png
- **Code** : `frontend/projects/webapp/src/app/pattern/amount-input/amount-input.ts:58-63`, `frontend/projects/webapp/src/app/ui/currency-input/currency-input.ts:100-107`
- **Actuel** : <input matInput type="number" inputmode="decimal" ...> with no spinner reset
- **Correction** : Move the spinner reset already in currency-input (appearance: textfield; ::-webkit-inner/outer-spin-button { appearance: none }) into amount-input's styles, or into one global rule for input[matInput][type=number], so both amount fields behave the same.
- **Règle** : craft-floor: browser surfaces carry the design; DESIGN.md: never recreate what exists, share it
- **Effort** : S · **Vérification** : adjusted, Confirmed: amount-input.ts:58 uses type=number with no spinner reset, while currency-input.ts:100-107 has one. This is a small native artefact in one desktop field, so P3 rather than P2.

#### ENTRY-14 · P3 · Welcome: kicker pill and a heavy M2-style language field

- **Écrans** : /welcome (both)
- **Observé** : A tracked, uppercase 'TON BUDGET PRÊT EN 2 MINUTES' pill with a pulsing dot sits above the title. Below the legal line, the language picker is a 56px outlined form field with a floating 'Langue' label. It is visually heavier than the OAuth buttons and reads as one more form step.
- **Preuve** : .pul-401-captures/entry/d-light-welcome.png; .pul-401-captures/entry/m-light-welcome.png; .pul-401-captures/entry/d-dark-welcome.png
- **Code** : `frontend/projects/webapp/src/app/feature/welcome/welcome-page.ts:56-62,214-220`, `frontend/projects/webapp/src/styles.scss:182-232 (.pulpe-eyebrow-*)`
- **Actuel** : An incumbent eyebrow pill, and pulpe-language-selector as an outlined mat-select.
- **Correction** : This is Maxime's call since both are incumbent. Either fold the '2 minutes' promise into the subtitle and drop the pill, or keep it without the uppercase tracking. Render the language choice as a compact text button with a language icon opening a mat-menu (label 'Français ▾'), so the CTA stack stays the visual end of the page.
- **Règle** : craft-floor Refuse (kicker/eyebrow above a heading); One Primary Action Rule
- **Effort** : S · **Vérification** : confirmed, Code confirmed: the .pulpe-eyebrow-pill is uppercase with 0.18em tracking and a pulsing dot, and the language selector is an outlined mat-select. No Choices.md entry covers either one. The finding is correctly framed as taste and Maxime's call, at P3.

#### ENTRY-15 · P3 · PIN field reads like a generic text input

- **Écrans** : /enter-vault-code, /setup-vault-code, /recover-vault-code (both)
- **Observé** : The 4-digit PIN goes into a standard outlined field ('Code PIN*' with a lock prefix) right under a lock or lock_open header icon, so there are two locks. Hint '4 chiffres'. Typed digits are small, left-aligned body text, with no sense of progress toward 4 digits, even though the field auto-submits at 4.
- **Preuve** : .pul-401-captures/entry/d-light-enter-vault.png; .pul-401-captures/entry/d-light-setup-vault-mismatch.png
- **Code** : `frontend/projects/webapp/src/app/feature/auth/enter-vault-code/enter-vault-code.ts:81-123`, `frontend/projects/webapp/src/app/feature/auth/setup-vault-code/setup-vault-code.ts (PIN + confirm fields)`
- **Actuel** : A plain mat-form-field for the PIN.
- **Correction** : Lowest-cost refinement inside the same mat-form-field: drop the redundant lock prefix and style the input as `text-center tabular-nums text-headline-small tracking-[0.5em]` with a 4-dot placeholder, so progress shows and auto-submit feels intentional. A 4-cell OTP-style input would need a custom component (Material 22 has none). Check iOS parity first.
- **Règle** : make-interfaces-feel-better (tabular numbers, optical clarity); DESIGN.md Inputs (PIN keeps a separate confirmation)
- **Effort** : S · **Vérification** : confirmed, Code confirmed: enter-vault has a lock_open header icon and also a matPrefix lock on the PIN field (enter-vault-code.ts:81-123), with inputmode numeric and a maxlength of 4. The proposal is a low-cost refinement inside the same mat-form-field and leaves the confirmation rule untouched. P3 is fair.


### 4.6

#### budget-11 · P2 · Vocabulaire de formes et de chips mélangé sur une même ligne

- **Écrans** : /budget/:id filtres, cartes grille, hors prévisions, tableau (both)
- **Observé** : Rangée de filtres: capsule segmentée « À pointer / Tout afficher » (rayon plein) à côté de chips de tag à rayon 8px; une fois sélectionné, un chip prend une coche et pousse ses voisins. Métadonnées: « Mensuel » est un mat-chip outlined à 8px, la date des hors prévisions est une pastille tonale rounded-full, le badge Compte séparé est encore une autre pastille. Les dialogues ont un rayon de 28px, hors de l'échelle 16/24/32.
- **Preuve** : .pul-401-captures/budget/tag-filter-on.png; .pul-401-captures/budget/details-desktop-grid-4.png; .pul-401-captures/budget/add-line-dialog.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/budget-tag-filter.ts:188-202`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-card.ts:206-215`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid.ts:309`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid.ts:384`, `frontend/projects/webapp/src/app/styles/_chips.scss`
- **Actuel** : Aucun override de forme des chips; les pastilles de métadonnées sont faites à la main en utilitaires.
- **Correction** : Full capsule on filter chips via mat.chips-overrides in _chips.scss, and one shared metadata pill. Drop the dialog-radius change.
- **Règle** : DESIGN.md Shapes: actions, filtres, recherches et rails emploient la capsule complète, rayons 16/24/32; Don't recréer un chip existant
- **Effort** : M · **Vérification** : adjusted, Chips: budget-tag-filter uses a mat-chip-listbox with the M3 default 8px corner next to the full capsule of the segmented control, against DESIGN Shapes (filters use the full capsule). The date pill is a hand-made rounded-full span (budget-grid.ts:309). Dialog radius: 28px is the M3 default and DESIGN.md sets no dialog radius, so that part is not a rule violation.

#### budget-13 · P2 · Tableau desktop: en-têtes numériques mal alignés et couleurs sémantiques mal employées

- **Écrans** : /budget/:id tableau (desktop)
- **Observé** : Les en-têtes « Prévu » et « Solde » restent à gauche alors que leurs valeurs sont à droite (valeur calculée text-align: start); seul « Reste » est aligné. La colonne Solde, un solde cumulé neutre, est toujours en bleu revenu. Les noms des lignes sont colorés bleu/ambre et ressemblent à des liens. Le survol passe la ligne en blanc (surface-container-lowest) au lieu d'une couche d'état.
- **Preuve** : .pul-401-captures/budget/details-desktop-table-1.png; .pul-401-captures/budget/details-desktop-table-3.png; dev-browser th computed: Prévu 'text-right' -> start, Reste 'text-right!' -> right, Solde 'text-right' -> start
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/budget-table.ts:86`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/budget-table.ts:144`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/budget-table.ts:283-286`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/cells/balance-cell.ts:36-37`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-table/cells/name-cell.ts`
- **Actuel** : Le text-right de Tailwind (dans un @layer) perd contre la règle MDC du header-cell qui n'est pas dans un layer; Solde en text-financial-income quand il est >= 0.
- **Correction** : Right-align numeric headers via column classes. Solde in text-on-surface when >= 0, keep text-financial-negative (amber) when negative. Line names in on-surface. Hover via a state layer.
- **Règle** : DESIGN.md Layout: libellé à gauche, montant aligné à droite; Semantic Color Rule; Rare Red Rule
- **Effort** : S · **Vérification** : adjusted, Headers at budget-table.ts:86/144 use text-right, which loses to the MDC rule (computed start, per the evidence). Hover goes to surface-container-lowest (:283-286). balance-cell.ts:36-37 shows a non-negative balance in income blue and a negative one in text-financial-negative (amber), not red. Switching a negative running balance to critical would contradict the Rare Red Rule unless it is the global month-end deficit.

#### budget-18 · P3 · Carte « Informations du budget » technique et overrides Material par !important

- **Écrans** : /budget/:id bas de page, sections de la grille (both)
- **Observé** : En bas du détail, une mat-card générique (avatar icône, titre, sous-titre « Détails et métadonnées ») expose l'UUID du budget en monospace, une troisième famille de police. Les en-têtes de section de la grille sont stylés avec des utilitaires !bg / !rounded / !shadow sur mat-expansion-panel. Le bouton Enregistrer utilise l'icône disquette.
- **Preuve** : .pul-401-captures/budget/details-desktop-grid-4.png; .pul-401-captures/budget/edit-line-dialog.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-page.html:165-208`, `frontend/projects/webapp/src/app/feature/budget/budget-details/components/budget-grid/budget-grid-section.ts:17-23`
- **Actuel** : font-mono sur l'ID; !bg-transparent !shadow-none !rounded-corner-large sur l'expansion panel.
- **Correction** : Drop the UUID and info-card part (dev-only). Replace the ! utilities on budget-grid-section with mat.expansion-overrides. The save icon remains an optional nit.
- **Règle** : DESIGN.md Two-Family Rule; Don't: surcharge CSS globale improvisée, Do: mixins mat.*-overrides()
- **Effort** : S · **Vérification** : adjusted, The 'Informations du budget' card with the monospace UUID is inside @if (isDevMode) (details-page.html:153, ts:138), so production users never see it. The rest is real: !bg-transparent !shadow-none !rounded-corner-large on mat-expansion-panel (budget-grid-section.ts:22).


### 4.7

#### budget-15 · P2 · Overlays mobiles incohérents et dialogues d'ajout et d'édition qui divergent

- **Écrans** : Prévoir une dépense, Modifier la prévision, détail de prévision mobile (both)
- **Observé** : Sur mobile, l'ajout d'une prévision s'ouvre en dialogue centré flottant, le détail en plein écran, la saisie de transaction en bottom sheet. L'ordre des champs diffère: ajout Nom, Nature, Mode, Montant, Tags; édition Nom, Montant, Nature, Tags. L'aide des Tags réserve un vide inégal entre Montant et Tags. L'aide « suivre tes dépenses » reste affichée pour un revenu.
- **Preuve** : .pul-401-captures/budget/demo-mobile-add-dialog.png; .pul-401-captures/budget/add-line-dialog.png; .pul-401-captures/budget/edit-line-dialog.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-line/create/dialog.ts`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-line/edit/dialog.ts`, `frontend/projects/webapp/src/app/feature/budget/budget-details/budget-details-dialog.service.ts:307`, `frontend/projects/webapp/src/app/feature/budget/budget-list/budget-list-page.ts:236-247`
- **Actuel** : Chaque dialogue choisit sa config selon le handset (budget-list-page recrée aussi son propre BreakpointObserver Handset).
- **Correction** : Sous 40rem, un seul gabarit pour les formulaires de ligne: plein écran (panelClass full-screen-dialog, déjà utilisé) avec action collée en bas, ou bottom sheet partout. Même ordre de champs à l'ajout et à l'édition. subscriptSizing="dynamic" sur les champs à aide pour un rythme de 16px. Aide des Tags adaptée à la nature. Breakpoint lu depuis la source du layout (Responsive Ownership).
- **Règle** : DESIGN.md Layout: les dialogues peuvent devenir plein écran sous 40rem; Responsive Ownership Rule; impeccable operate: vocabulaire de composants cohérent
- **Effort** : M · **Vérification** : confirmed, The dialog service mixes MatDialog (AddBudgetLineDialog :113), bottom sheets for transactions (:172, :209) and the full-screen panel (budget-grid.ts:83-92). budget-list-page.ts:232 builds its own BreakpointObserver(Handset), which breaks the Responsive Ownership Rule. Field-order differences are visible in the evidence screenshots. Cited line :307 is the spread side sheet, a minor pointer error.


## Phase 5 — Mode sombre et couleur sémantique


### 5.1

#### dashboard-1 · P2 · Income loses its blue in dark mode (near-white amounts, grey avatar)

- **Écrans** : /dashboard recent transactions, /dashboard history chart, month recap dialog (both)
- **Observé** : In dark mode, income amounts render rgb(210,228,255), a pale lavender that reads as ordinary on-surface text next to the clearly amber expenses and green savings. The income avatar arrow is grey, and the history chart's income bars are near-white. The 'revenu bleu' cue that DESIGN.md lists as a key characteristic disappears in dark.
- **Preuve** : .pul-401-captures/dashboard/d-dark-lists.png; .pul-401-captures/dashboard/m-dark-lists.png; .pul-401-captures/dashboard/d-dark-outlook-reload.png; computed color of '2'040.00 CHF' in dark = rgb(210, 228, 255)
- **Code** : `frontend/projects/webapp/src/app/styles/_financial-colors.scss:105`, `frontend/projects/webapp/src/app/styles/_financial-colors.scss:82`
- **Actuel** : .dark-theme { --pulpe-financial-income: var(--mat-sys-on-tertiary-container); } (tertiary tone 90, almost achromatic on dark surfaces)
- **Correction** : In .dark-theme map --pulpe-financial-income to var(--mat-sys-tertiary) (tone 80, clearly blue, still >= 4.5:1 on surface-container-low). Keep on-tertiary-container only for text that sits on tertiary-container. The chart reads the same token, so its bars follow. Recheck contrast for the amount text and the avatar tint (bg-financial-income/10).
- **Règle** : DESIGN.md Semantic Color Rule + 'Palette financière sémantique : revenu bleu'; .dark-theme 'remappe leurs rôles sans changer leur sens'
- **Effort** : S · **Vérification** : adjusted, Confirmed: _financial-colors.scss:105 maps .dark-theme --pulpe-financial-income to on-tertiary-container (tone 90). Screenshot d-dark-lists.png shows income amounts (2'040.00, 2'000.00) near-white next to orange expenses and green savings. Lowered to P2: the Semantic Color Rule doubles every financial colour with an arrow icon or label, so the meaning survives and only the blue cue is lost. Line 82 (--pulpe-financial-income-dark) is a separate accent variant, not the cause.

#### budget-17 · P2 · Pills financières déséquilibrées: le conteneur ambre est bien plus pâle

- **Écrans** : /budget/:id pills Revenus / Dépenses / Épargne (both)
- **Observé** : Dans le trio de pills, Revenus (tertiary-container) et Épargne (primary-container, vert vif) ont un ton Material généré, tandis que Dépenses est presque blanc (#fff3e0). La dépense paraît éteinte et l'épargne crie.
- **Preuve** : .pul-401-captures/budget/details-desktop-light.png; .pul-401-captures/budget/details-mobile-0.png
- **Code** : `frontend/projects/webapp/src/app/styles/_financial-colors.scss:20`, `frontend/projects/webapp/src/app/styles/_financial-colors.scss:27`, `frontend/projects/webapp/src/app/styles/_financial-colors.scss:73-75`
- **Actuel** : --pulpe-amber-container codé à la main (#fff3e0 clair, #2a1f10 sombre), contre des conteneurs Material générés pour les autres rôles.
- **Correction** : Générer --pulpe-amber-container à la même tonalité que les autres conteneurs (T90 en clair, T30 en sombre, depuis la graine #AF5600 via la même rampe que _theme-colors.scss), en vérifiant le contraste de --pulpe-amber-on-container. Tous les consommateurs de --pulpe-financial-expense-light en profitent.
- **Règle** : DESIGN.md Semantic Color Rule et Financial States; la palette doit rester équilibrée entre rôles
- **Effort** : S · **Vérification** : confirmed, _financial-colors.scss:20/27 hard-codes --pulpe-amber-container #fff3e0 and #2a1f10, while income and savings use Material containers. The pill trio in details-mobile-0.png shows a near-white Dépenses next to a saturated Épargne. No Choices.md entry fixes this tint. Changing it touches every --pulpe-financial-expense-light and negative-light consumer, so check them.


### 5.2

#### dashboard-13 · P2 · Charts keep the old theme after a light/dark switch

- **Écrans** : /dashboard history chart, /dashboard projection chart (both)
- **Observé** : After switching to dark (OS setting or the in-app toggle) without reloading, the history chart keeps its light palette: axis ticks and legend in dark grey on a dark card (near-invisible), and light-theme bar colours. Only a reload re-resolves the colours.
- **Preuve** : .pul-401-captures/dashboard/d-dark-outlook.png; .pul-401-captures/dashboard/d-dark-outlook-reload.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-history-chart.ts:168-174`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-future-projection-chart.ts:213-216`, `frontend/projects/webapp/src/app/core/theme/theme.service.ts:25`
- **Actuel** : afterNextRender(() => this.#theme.set(resolveChartThemeColors(this.#doc))) runs once
- **Correction** : Inject ThemeService and re-resolve inside an effect that reads themeService.isDark() (after render, for example afterRenderEffect), so the #theme signal and the chart config update on every theme change. Apply the same change in both chart components (or in core/chart/chart-theme as a shared injectable signal).
- **Règle** : DESIGN.md Colors: .dark-theme remaps roles without changing their meaning; craft-floor contrast
- **Effort** : S · **Vérification** : confirmed, Code confirmed: both chart components set #theme once in afterNextRender (dashboard-history-chart.ts:168-174, future-projection:213-216), and ThemeService exposes an isDark computed signal (theme.service.ts:25). After an in-app or OS theme switch, the charts keep the colours resolved at first render. Re-resolving in afterRenderEffect while reading isDark() is a valid Angular 22 fix.


### 5.3

#### TEMPLATESGOALS-4 · P2 · Goal chart and progress borrow income/expense colors: target line in expense amber, projection in income blue

- **Écrans** : /savings-goals/:id (both)
- **Observé** : The 'Cible' line and its legend swatch are amber (expense role), and the 'Projection' dashed line, its dot and the projected layer of the progress bar are blue (income/tertiary role). A reader of a budget app reads amber as spending or overrun and blue as income, which is not what these lines mean. It also contradicts the page's own 'no amber' rule.
- **Preuve** : .pul-401-captures/templates-goals/goal-detail-desktop-light-0.png; .pul-401-captures/templates-goals/goal-detail-desktop-dark.png
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.config.ts:239-243`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.config.ts:250-258`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-projection-chart.ts:69-74`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:253-257,324,345`
- **Actuel** : target borderColor: theme.expense and legend bg-financial-expense; projection borderColor: theme.income; projected progress layer bg-tertiary; legend dots bg-tertiary.
- **Correction** : Keep everything in the savings hue plus neutrals. Target: a 1.5px on-surface-variant (or outline) line, optionally dashed with a small 'Cible' end label. Projection: the savings color, dashed, at about 55% opacity (colorWithAlpha(theme.savings, .55)). Projected progress layer: bg-financial-savings/35 (or a --pulpe-financial-savings-container role) behind the solid confirmed layer. Update the legend swatches and stat dots to match.
- **Règle** : Semantic Color Rule; RG-002; DESIGN 'une couleur financière est toujours doublée d'un libellé' (here the color means the wrong thing).
- **Effort** : S · **Vérification** : confirmed, goal-projection-chart.config.ts: projection in theme.income, target in theme.expense, legend swatch bg-financial-expense. Projected layer and dots in bg-tertiary on the detail page. docs/SAVINGS.md §10.1: 'vert épargne et neutres, jamais ambre ou rouge'.


### 5.4

#### ENTRY-8 · P2 · Dark mode: the entry card sits darker than the page and reads as a hole

- **Écrans** : /login, /signup, /welcome, /maintenance, /reset-password (both)
- **Observé** : In dark mode the card fill is surface-container-lowest, the darkest tone in the ramp. That is darker than the surface and the halo around it, and the green ambient shadow is invisible on near-black. The card looks recessed instead of raised, the reverse of M3 dark elevation, where higher surfaces get lighter.
- **Preuve** : .pul-401-captures/entry/d-dark-login.png; .pul-401-captures/entry/d-dark-maintenance.png; .pul-401-captures/entry/m-dark-signup.png
- **Code** : `frontend/projects/webapp/src/styles.scss:165-181 (.pulpe-entry-card background + shadow)`, `frontend/projects/webapp/src/styles.scss:112-115 (.dark-theme only tunes the glow)`
- **Actuel** : A single card fill for both themes. Dark mode only raises the glow strength.
- **Correction** : Under .dark-theme: `.pulpe-entry-card { background: var(--mat-sys-surface-container-low); box-shadow: 0 0 0 1px color-mix(in srgb, var(--mat-sys-outline-variant) 40%, transparent), 0 20px 40px -20px rgb(0 0 0 / .5); }`. That gives a tonal lift plus a hairline, so the card separates from the halo.
- **Règle** : DESIGN.md Tonal-First Rule and Entry ambient shadow ('faire émerger du halo'); M3 dark-theme tonal elevation
- **Effort** : S · **Vérification** : confirmed, Screenshot d-dark-login.png shows the card clearly darker than the halo around it. Code: .pulpe-entry-card uses surface-container-lowest in both themes (styles.scss:165-181), and .dark-theme only raises the glow. This is the reverse of M3 tonal elevation and of DESIGN's 'émerger du halo'. The fix is a scoped token change.

#### TEMPLATESGOALS-14 · P3 · Month timeline year separator is a 2px near-black rule (bright white in dark mode)

- **Écrans** : /savings-goals/:id (both)
- **Observé** : Each year group ('2026', '2027') is underlined with a 2px on-surface rule. It is the harshest line on an otherwise tonal page and becomes a bright white bar in dark mode. The column headers are uppercase with letter-spacing, which DESIGN keeps exceptional.
- **Preuve** : .pul-401-captures/templates-goals/goal-detail-desktop-light-1.png; .pul-401-captures/templates-goals/goal-detail-desktop-dark-1.png; .pul-401-captures/templates-goals/goal-detail-mobile-1.png
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-month-timeline.ts:136`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/components/goal-month-timeline.ts:108`
- **Actuel** : class="border-b-2 border-on-surface ..." on the year row; header 'uppercase tracking-wide'.
- **Correction** : Use a tonal band for the year row (bg-surface-container, no border) or a 1px border-outline-variant. Drop uppercase on column headers (label-small 600 in on-surface-variant is enough).
- **Règle** : Tonal-First Rule; DESIGN Shapes 'bordures fines, continues'; Label 'capitales exceptionnelles'.
- **Effort** : S · **Vérification** : confirmed, goal-month-timeline.ts:136 'border-b-2 border-on-surface' and :108 'uppercase tracking-wide'. DESIGN: thin borders, capitals exceptional.


### 5.5

#### NETWORTH-SETTINGS-12 · P3 · Net worth reads Material foundation tokens where Pulpe roles exist

- **Écrans** : /net-worth (both)
- **Observé** : The hero and the « Ce que j'ai » pill use --mat-sys-primary-container directly. The hero radius is a literal rounded-[32px]. The debt color uses the --pulpe-amber primitive (whose own file says to change only primitives there and to consume roles elsewhere). The intro dialog reads --mat-sys-* 24 times and the separated guide 16 times.
- **Preuve** : grep -c mat-sys-: net-worth-page.ts 7, net-worth-intro-dialog.ts 24, separated-guide-dialog.ts 16
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:132`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:353`, `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:372`, `frontend/projects/webapp/src/app/feature/net-worth/components/net-worth-section.ts:168`, `frontend/projects/webapp/src/app/styles/_financial-colors.scss:75`
- **Actuel** : background: var(--mat-sys-primary-container); rounded-[32px]; .amber { color: var(--pulpe-amber) } repeated in page, section and row.
- **Correction** : Use var(--pulpe-financial-savings-light) for the hero and gross pill, var(--pulpe-surface-radius-hero) for the hero radius, and a single debt role (for example a --pulpe-financial-debt alias of --pulpe-financial-expense) in place of the three local .amber classes.
- **Règle** : DESIGN.md Three-Layer Token Rule and Semantic Color Rule
- **Effort** : S · **Vérification** : confirmed, rounded-[32px] at net-worth-page.ts:132, --mat-sys-primary-container at :353/:372, --pulpe-amber primitive at :380 and net-worth-section.ts:168. --pulpe-financial-savings-light and --pulpe-surface-radius-hero exist.

#### SHELL-SYSTEM-14 · P3 · Shell chrome details: no 404 feedback, early-adopter gold off-palette, demo banner announced as an alert

- **Écrans** : Unknown URL, Early-adopter badge and dialog, Demo mode banner (both)
- **Observé** : Opening /budgetz/foo while logged in lands silently on /dashboard (** goes to /welcome, which forwards), so a mistyped or outdated link gives no explanation. The early-adopter dialog hard-codes an amber/gold palette (#ffd54f, #f57f17, #ffca28, rgba(255,193,7,...)), while its toolbar badge is tertiary blue, so the same feature has 2 colour identities, neither one a Pulpe token (code only, not rendered for the seed account). The demo banner combines role="alert" (assertive) with aria-live="polite", so it is announced as an alert on every load.
- **Preuve** : navigation to http://localhost:4401/budgetz/foo resolved to http://localhost:4401/dashboard; impeccable detect: 6 design-system-color hits in layout/early-adopter-dialog.ts:53-75; .pul-401-captures/shell-system/m-grid4.png
- **Code** : `frontend/projects/webapp/src/app/app.routes.ts:174-177`, `frontend/projects/webapp/src/app/layout/early-adopter-dialog.ts:47-75`, `frontend/projects/webapp/src/app/layout/main-layout.ts:697-713`, `frontend/projects/webapp/src/app/layout/main-layout.ts:253-259`
- **Actuel** : Redirect wildcard; local gold colours; role=alert on a persistent banner.
- **Correction** : Add a lightweight not-found route inside the authenticated shell that renders pulpe-state-card variant="empty" with one 'Retour au tableau de bord' action, and keep the welcome redirect for anonymous users. Restyle the early-adopter icon with tertiary-container tokens to match its badge (or one new --pulpe-* token if gold is intended). Change the demo banner to role="status" (or drop the role) and keep aria-live polite.
- **Règle** : DESIGN.md StateCard covers empty/error states; Semantic Color Rule and Three-Layer Token Rule; impeccable polish: recovery paths connect.
- **Effort** : S · **Vérification** : confirmed, Confirmed in code: the wildcard redirects to /welcome (app.routes.ts:174-177); early-adopter-dialog.ts:47-75 hard-codes amber hex and rgba values, while the badge uses tertiary-container; the demo banner (main-layout.ts:253-259) sets role="alert" together with aria-live="polite", and role alert implies assertive. No documented choice covers any of these. P3 is fair.

#### dashboard-8 · P2 · Product tour theme: non-concentric spotlight, invisible dark-mode states, popover over its target

- **Écrans** : product tour steps 1-3 (both)
- **Observé** : The spotlight is a white frame with an 8px radius around a 32px-radius hero and 24px-radius cards, so the corners clash. In dark mode the disabled 'Précédent' is rgba(28,27,31,.38) on a dark popover (invisible) and the footer rule is rgba(0,0,0,.12) (invisible), because they reference --mat-sys-*-rgb variables that do not exist in Material 22. On step 1 the popover covers the bottom of the hero it explains, including the Pointé/Engagé gloss. The shadow is a hard-coded rgba, and driver.css leaves transition: all on the popover.
- **Preuve** : .pul-401-captures/dashboard/d-light-initial.png; .pul-401-captures/dashboard/demo-initial.png; .pul-401-captures/dashboard/tour-dark.png; prev-btn color rgba(28, 27, 31, 0.38) | footer border rgba(0, 0, 0, 0.12) in dark
- **Code** : `frontend/projects/webapp/src/app/core/product-tour/product-tour.service.ts:255-263`, `frontend/projects/webapp/src/app/core/product-tour/product-tour.css:22-28`, `frontend/projects/webapp/src/app/core/product-tour/product-tour.css:129-135`, `frontend/projects/webapp/src/app/core/product-tour/product-tour.css:179-182`, `frontend/projects/webapp/src/app/core/product-tour/product-tour.css:297`
- **Actuel** : stagePadding: 10, stageRadius: 8, overlayColor #000 @ .55; rgba(var(--mat-sys-on-surface-rgb, 28,27,31), .38); border-top rgba(var(--mat-sys-outline-variant-rgb,0,0,0),.12); box-shadow 0 4px 8px rgba(0,0,0,.24)
- **Correction** : Set stageRadius to 24 and stagePadding to 8 so 24+8 sits close to the hero's 32 (or set a per-step radius on the hero step). Replace the rgb fallbacks with color-mix(in srgb, var(--mat-sys-on-surface) 38%, transparent) and var(--mat-sys-outline-variant). Use box-shadow: var(--mat-sys-level2). Add transition-property: opacity, transform. Give step 1 an explicit side 'top' or 'bottom' with align 'start' so the popover sits beside the hero, not on it. In dark, raise the overlay opacity (about .7) so the spotlight still separates.
- **Règle** : skill: concentric border radius; DESIGN.md Three-Layer Token Rule; WCAG contrast in dark
- **Effort** : S · **Vérification** : confirmed, Code confirmed: stageRadius 8 and stagePadding 10 (product-tour.service.ts:255-263). product-tour.css uses rgba(var(--mat-sys-on-surface-rgb, 28,27,31), .38) and rgba(var(--mat-sys-outline-variant-rgb, 0,0,0), .12). Material 22 does not emit those -rgb variables, so the light fallbacks apply in dark mode as well. The hard-coded rgba shadow is confirmed too. The fixes (color-mix, var(--mat-sys-outline-variant), level2) follow the three-layer token rule.


## Phase 6 — Mise en page écran par écran


### 6.1

#### ENTRY-4 · P2 · No shared entry header: five heading styles, no text balance, back link present on some steps only

- **Écrans** : /login, /signup, /forgot-password, /reset-password, /setup-vault-code, /enter-vault-code, /recover-vault-code, /mcp-consent, /maintenance, /legal/* (both)
- **Observé** : Login, signup, forgot, setup and recover use headline-large/display-small bold, centered. enter-vault and mcp-consent use headline-medium, left-aligned in an icon row with a border-bottom. reset-invalid uses text-2xl. maintenance and force-update use headline-large at regular weight, which looks lighter than every other title. Legal uses display-small at regular weight. Only welcome and complete-profile set text-wrap: balance, so orphans show up: 'PIN' alone on its line (enter-vault mobile, recover desktop), 'revoir' and 'laissé' (login mobile). Back links appear on signup but not on setup-vault or enter-vault.
- **Preuve** : .pul-401-captures/entry/m-light-enter-vault.png; .pul-401-captures/entry/d-light-recover-vault.png; .pul-401-captures/entry/m-light-signout-1.png; .pul-401-captures/entry/d-light-maintenance.png; .pul-401-captures/entry/d-light-reset.png
- **Code** : `frontend/projects/webapp/src/app/feature/auth/login/login.ts:59-68`, `frontend/projects/webapp/src/app/feature/auth/enter-vault-code/enter-vault-code.ts:56-71`, `frontend/projects/webapp/src/app/feature/auth/reset-password/reset-password.ts:57,76`, `frontend/projects/webapp/src/app/feature/maintenance/maintenance-page.ts:23`, `frontend/projects/webapp/src/app/pattern/force-update/force-update-gate.ts:29`, `frontend/projects/webapp/src/app/feature/legal/components/terms-of-service.ts:15,24`
- **Actuel** : Each page hand-writes its own icon, h1, subtitle and back-link block with different Tailwind classes.
- **Correction** : Add a `pulpe-entry-header` in app/ui with inputs: optional back link, optional hero icon (ENTRY-3), title, subtitle. It renders Manrope 700 headline-large -> display-small at md, `text-wrap: balance` on the title and `pretty` on the subtitle, centered, with fixed 16/24px spacing. Use it on every entry card plus maintenance and force-update. Always reserve the back-link row (empty slot when there is no back target) so the content below starts at the same y on every step.
- **Règle** : DESIGN.md Typography (Headline = Manrope 700) and Entry and Onboarding ('carte stable'); make-interfaces-feel-better typography.md (balance headings, pretty body); 'Don't recreate a component already in app/ui'
- **Effort** : M · **Vérification** : confirmed, Code confirmed: login uses headline-large md:display-small bold centred; enter-vault uses headline-medium in a left-aligned icon row with border-b (56-71); reset uses text-2xl; maintenance and force-update use headline-large with no weight. A shared entry header matches DESIGN's 'carte stable'. Note the overlap: SHELL-SYSTEM-3 fixes the weights globally and SHELL-SYSTEM-13 adds text-wrap balance globally, so this finding reduces to the shared component and the fixed back-link slot.

#### ENTRY-5 · P2 · Onboarding breaks visually at step 3, and progress is shown twice

- **Écrans** : /signup, /setup-vault-code, /complete-profile (both)
- **Observé** : Steps 1 and 2 are a centered white card on the halo. Step 3 suddenly becomes a full-bleed rounded main-layout panel with a two-column left-aligned grid, no halo, and an email + logout header. Between steps 1 and 2 the stepper also jumps from y=139 to y=83, because signup has a back link above it and setup does not. Step 3 stacks the 3-step journey and a second ad-hoc '1 Toi / 2 Tes charges' pill stepper. That second stepper does not reuse StepProgress and uses transition-all duration-500.
- **Preuve** : .pul-401-captures/entry/d-light-signup.png; .pul-401-captures/entry/d-light-after-signup.png; .pul-401-captures/entry/d-light-complete-profile-1.png; .pul-401-captures/entry/m-light-complete-profile-1-full.png
- **Code** : `frontend/projects/webapp/src/app/app.routes.ts:95-111 (complete-profile under main-layout)`, `frontend/projects/webapp/src/app/layout/main-layout.ts:330-345 (focus mode header)`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:107-152 (double progress, stepper-pill transition-all duration-500)`, `frontend/projects/webapp/src/app/feature/auth/signup/signup.ts:72-81`, `frontend/projects/webapp/src/app/feature/auth/setup-vault-code/setup-vault-code.ts:67`
- **Actuel** : Steps 1-2 use the auth layout. Step 3 uses the authenticated main layout in focus mode, with its own surface and its own local stepper.
- **Correction** : Keep the halo world through step 3: in focus mode, give the main content surface the `pulpe-gradient` background and center the onboarding column (the desktop live preview can stay as the right column). Put the stepper in a fixed slot (see the reserved back-link row in ENTRY-4). Replace the local pills with a plain 'Étape 1 sur 2' label-medium under the journey, or a compact StepProgress variant, and remove transition-all. Check Choices.md with Maxime before moving routes; no prior decision was found there.
- **Règle** : DESIGN.md Entry and Onboarding ('La carte d'entrée reste centrée et stable entre inscription, sécurité et premier budget'); 'Don't recreate a component already in app/ui'; make-interfaces-feel-better performance.md (never transition: all)
- **Effort** : L · **Vérification** : confirmed, Code confirmed: complete-profile is routed under main-layout in focus mode (app.routes.ts:95-111), while steps 1-2 use AuthLayout. DESIGN Entry and Onboarding says the entry card stays centred and stable from signup through the first budget. complete-profile-page.ts has its own pill stepper with transition-all. No Choices.md entry covers the step 3 layout. The proposal already asks for Maxime's go before moving routes. Effort L is fair.

#### ENTRY-9 · P3 · Loose form rhythm: about 44px of dead space between fields and links far from their field

- **Écrans** : /login, /signup, /setup-vault-code, /recover-vault-code, /forgot-password (both)
- **Observé** : On login the email field ends at y=481 and the password field starts at y=525. Combined with space-y-6, the reserved subscript row leaves a 44px gap even without errors. 'Mot de passe oublié ?' floats 44px below the password field, and the signup criteria list starts 40px below it. The forms look sparse and the help is detached from the control it belongs to.
- **Preuve** : .pul-401-captures/entry/d-light-login.png; .pul-401-captures/entry/d-light-login-errors.png; .pul-401-captures/entry/d-light-signup.png
- **Code** : `frontend/projects/webapp/src/app/feature/auth/login/login.ts:101,168-174`, `frontend/projects/webapp/src/app/feature/auth/signup/signup.ts:122,191`
- **Actuel** : mat-form-field uses the default fixed subscript sizing, stacked with Tailwind space-y-4/6.
- **Correction** : If wanted, set subscriptSizing="dynamic" on the entry fields (or provide MAT_FORM_FIELD_DEFAULT_OPTIONS on AuthLayout) with a 16px gap, accepting that an error will push content down. Pull the forgot link and the criteria list up to about 8px under their field.
- **Règle** : DESIGN.md spacing rhythm 16/24/32; craft-floor Spacing (tight groups, generous separation)
- **Effort** : S · **Vérification** : adjusted, Code confirmed: login uses space-y-6 with the default fixed subscript, which adds roughly 20px of reserved space under each field, and the forgot link sits after it with only -mt-2. The fixed subscript is Material's deliberate choice to avoid layout jumps when an error appears. Switching to dynamic trades that stability for density, so this is a taste-level P3, not a defect.

#### ENTRY-10 · P3 · Small touch targets on entry text links and an uneven secondary-link pattern

- **Écrans** : /login, /enter-vault-code, /welcome, /signup (mobile)
- **Observé** : Measured at 390px: 'Mot de passe oublié ?' 130x16, 'Code perdu ?' 80x16, welcome 'Se connecter →' 106x21, 'CGU' 26x16. The 'Nouveau sur Pulpe ? / Créer un compte' row uses a matButton text button whose label sits about 3px below the sentence baseline, while welcome uses the underlined .pulpe-inline-signin link. That is two treatments for the same 'switch to sign in/up' affordance.
- **Preuve** : dev-browser eval mobile login: 'Mot de passe oublié ?:130x16', enter-vault: 'Code perdu ?:80x16', welcome: 'Se connecter arrow_forwa:106x21 | CGU:26x16'; .pul-401-captures/entry/m-light-signup.png; .pul-401-captures/entry/m-light-enter-vault.png
- **Code** : `frontend/projects/webapp/src/app/feature/auth/login/login.ts:168-174,192-200`, `frontend/projects/webapp/src/app/feature/auth/signup/signup.ts:244-246`, `frontend/projects/webapp/src/app/feature/auth/enter-vault-code/enter-vault-code.ts:156-162`, `frontend/projects/webapp/src/styles.scss:287-320 (.pulpe-inline-signin)`
- **Actuel** : Inline anchors with text-body-small and no minimum height. A mix of matButton and .pulpe-inline-signin for the same job.
- **Correction** : Give .pulpe-inline-signin `min-height:44px` with inline-flex/align-items:center (it already has the hover underline and arrow nudge). Use it for every sign-in/sign-up switch and for the forgot and lost-code links. Keep the legal links inline but extend their hit area with padding-block on mobile.
- **Règle** : make-interfaces-feel-better surfaces.md (44x44 minimum hit area on touch); WCAG 2.5.8 target size
- **Effort** : S · **Vérification** : adjusted, The sizes are plausible: login.ts:168-174 is a text-body-small inline anchor with no min-height, and the sign-in/sign-up switch is a matButton in login while welcome uses .pulpe-inline-signin. WCAG 2.5.8 (AA) asks for 24px or enough spacing, and makes an exception for links inside a sentence. 'CGU' is inline, and the forgot link has free space around it, so this is not a clear AA failure. 44px is the AAA and HIG target. P3 polish.

#### ENTRY-12 · P3 · Onboarding step 1 on mobile: CTA not sticky, truncated tile, loud selection, amounts not tabular

- **Écrans** : /complete-profile (mobile)
- **Observé** : On mobile, step 1's 'Continuer' sits after the roughly 230px-tall live preview card, about 1100px down the page. Step 2 does have the sticky footer. The CHF tile truncates to 'Franc su…' at 390px because flag emoji + check icon + 2px border eat the width. The selected tile is a saturated primary-container fill with a 2px border, the loudest element on the screen. Its `transition-all duration-300` is dead code, shadowed by the component style. Amounts in the mobile summary have no tabular-nums, and in the preview the unit 'CHF' is the same size as the figure.
- **Preuve** : .pul-401-captures/entry/m-light-complete-profile-1-full.png; .pul-401-captures/entry/m-light-cp-step2.png; .pul-401-captures/entry/d-dark-complete-profile-1.png
- **Code** : `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:194-232 (currency tile)`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:332-360 (step 1 preview + CTA, non-sticky)`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:419-445 (mobile summary, no tabular-nums)`, `frontend/projects/webapp/src/app/feature/complete-profile/complete-profile-page.ts:813-831 (step 2 sticky footer to reuse)`, `frontend/projects/webapp/src/app/feature/complete-profile/components/onboarding-live-preview.ts:104-109`
- **Actuel** : Step 1 and step 2 have different footer treatments. The custom radio tiles are tuned by hand.
- **Correction** : Reuse the step 2 sticky footer (safe-area + top fade) for step 1 on handset, and show the preview as the compact 3-column summary below lg. Tiles: selected = surface-container-high + 2px primary border + on-surface text, with the check placed in the corner so the native name fits. Add tabular-nums to the summary, and render units with ui/currency-suffix (or a smaller label-sized span) per the Stable Amount Rule.
- **Règle** : DESIGN.md Layout ('Les longs formulaires d'onboarding conservent une action primaire sticky'), Stable Amount Rule, Tonal-First Rule
- **Effort** : M · **Vérification** : confirmed, Code consistent: the step 1 CTA is not sticky while step 2 has the sticky footer, which DESIGN Layout requires for long onboarding forms. The currency tile's transition-all duration-300 is overridden by the unlayered component .currency-tile transition, so it is dead. The mobile summary has no tabular-nums. The truncation and selection loudness come from the screenshots and were not re-measured. P3 is fair.


### 6.2

#### dashboard-14 · P3 · Long names truncated hard on phones because the amount column reserves 112px

- **Écrans** : /dashboard mobile forecasts, /dashboard mobile recent transactions (mobile)
- **Observé** : At 390px, three of the five forecast names cut off mid-word ('Épargne MacBook …', 'Épargne Vacances …', 'Épargne Fond d'urg…'), as do transaction names ('Prime fin d'année …', 'Virement vers 3è…'). Meanwhile '250 CHF' needs far less than the min-w-28 (112px) column plus kind icon. The label is what tells two savings rows apart.
- **Preuve** : .pul-401-captures/dashboard/m-light-2.png; .pul-401-captures/dashboard/m-light-3.png
- **Code** : `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:254`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-unchecked-forecasts.ts:232`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-recent-transactions.ts:123`
- **Actuel** : amount column 'grid min-w-28 shrink-0 justify-items-end'; name 'truncate flex-1 min-w-0'
- **Correction** : Keep min-w-28 (or reduce it only slightly on handset). On handset, replace the name's truncate with line-clamp-2 plus text-wrap: pretty, and keep truncate from sm up.
- **Règle** : DESIGN.md Layout: financial lists stay scannable (label left, amount right); skill: long text handling
- **Effort** : S · **Vérification** : adjusted, Confirmed: the name is 'truncate flex-1 min-w-0' and the amount column is 'grid min-w-28 shrink-0 justify-items-end' (dashboard-unchecked-forecasts.ts:254). The min-w-28 is what lines up the kind icons and amounts in one column across rows; removing it would make them jag. The label truncation is a real readability cost on phones, but a minor one.

#### dashboard-17 · P3 · Desktop composition: hero lines run past 100 characters, savings card floats in empty space

- **Écrans** : /dashboard desktop (desktop)
- **Observé** : At 1440px the hero verdict ('Ce que tu as saisi dépasse … Jour 12 sur 31.') and the gloss run on one line about 110 characters long across 1200px, while the right half of the hero is empty. In the outlook, the savings summary stretches to its taller next-month sibling and centres a thin bar and one sentence in a 220px box.
- **Preuve** : .pul-401-captures/dashboard/d-light-top.png; .pul-401-captures/dashboard/d-light-outlook2.png
- **Code** : `frontend/projects/webapp/src/app/ui/dashboard-hero/dashboard-hero.ts:181`, `frontend/projects/webapp/src/app/feature/current-month/components/dashboard-savings-summary.ts:97`
- **Actuel** : .progress-verdict with no measure; savings wrapper 'flex-1 flex flex-col justify-center' inside a stretched grid
- **Correction** : Cap the verdict and gloss at max-width: 65ch with text-wrap: pretty. For the savings card, top-align the content (justify-start) and let the grid row size to content with lg:items-start, or move the 'X sur Y' figures into a two-value stat row so the card carries real content.
- **Règle** : craft-floor: body measure 65-75ch, spacing hierarchy; skill: text-wrap pretty
- **Effort** : S · **Vérification** : confirmed, Code consistent: .progress-verdict (dashboard-hero.ts:181) has no max-width, and the savings wrapper centres its content vertically inside a stretched grid row. Line length past 65ch at 1440px is a craft-floor issue, not a rule breach. P3 is fair.


### 6.3

#### budget-16 · P2 · Liste des budgets: pas de point d'arrivée après création, mois courant enfoui sur mobile

- **Écrans** : /budget liste, Créer un budget (both)
- **Observé** : Compte démo: après « Créer le budget » (06.2027), on reste sur l'onglet 2026. Seul le snackbar « Ton budget est prêt / Fermer » s'affiche, et la nouvelle tuile est dans un onglet caché. Sur mobile, le mois courant (décembre) est la dernière tuile après environ 1400px de défilement. Les actions de l'en-tête passent à la ligne sous le titre, et Planifier y devient une capsule tonale d'icône seule (le libellé ne s'affiche qu'à partir de xl). La grille des tuiles a un gap de 20px, hors du rythme 16/24.
- **Preuve** : .pul-401-captures/budget/create-budget-after-3.png; .pul-401-captures/budget/list-mobile-light.png; .pul-401-captures/budget/list-mobile-light-scrolled.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget/budget-list/budget-list-page.ts:330-343`, `frontend/projects/webapp/src/app/feature/budget/budget-list/budget-list-page.ts:106-120`, `frontend/projects/webapp/src/app/ui/calendar/year-calendar.ts:46`
- **Actuel** : Le résultat de afterClosed() n'est pas exploité; aucun scroll vers le mois courant; label tonal hidden xl:inline.
- **Correction** : Après création: sélectionner l'onglet de l'année créée, faire défiler jusqu'à la tuile, lui donner un fond tonal bref (même motif que l'enter du point budget-4) et une action « Ouvrir » dans le snackbar. Sur mobile, amener la tuile du mois courant dans la vue au premier rendu (scrollIntoView block:'center'). Sous md, regrouper les deux exports dans un menu more_vert et garder Planifier en matIconButton ou avec son libellé. gap-4 md:gap-6.
- **Règle** : impeccable operate: le retour d'action et la continuité d'état; DESIGN.md espacements 16/24/32
- **Effort** : M · **Vérification** : confirmed, budget-list-page.ts:337-341 awaits afterClosed() and ignores the result. The Planifier label is 'hidden xl:inline'. year-calendar.ts:46 uses gap-5 (20px) on mobile. Nothing scrolls to the current month.


### 6.4

#### TEMPLATESGOALS-13 · P2 · Goal list cards show no progress, and on mobile each card spends about 270px mostly on a decorative icon

- **Écrans** : /savings-goals (both)
- **Observé** : The list shows the target, dates and 'Voir l'objectif', but not how far each goal is ('55 % atteint' is only on the detail page). A completed goal is told apart only by a green tint and an 'Atteint' pill. On mobile only 2.5 goals fit per screen, because of the 44px icon tile, generous spacing and a full-width 'Voir l'objectif' row inside an already clickable card.
- **Preuve** : .pul-401-captures/templates-goals/goals-list-desktop-light.png; .pul-401-captures/templates-goals/goals-list-mobile.png; .pul-401-captures/templates-goals/demo-goals-list.png
- **Code** : `frontend/projects/webapp/src/app/feature/savings-goals/components/savings-goal-card.ts:41-132`, `shared/src/calculators/savings-goal-progress (computeSavingsGoalProgress)`
- **Actuel** : The card renders target, dates and an 'open' row. The list API returns no saved amount (progress is computed only on the detail page).
- **Correction** : If the list payload can carry the confirmed amount (or reuse computeSavingsGoalProgress client-side where data allows), add the detail page's 2-layer bar in a compact 6px form, plus '1'650 / 3'000 CHF' in tabular-nums, under the title. On handset, drop the 'Voir l'objectif' row (the whole card is the link, the arrow can sit in the title row) and shrink the icon to 32px. Effort is L if the API has to change; otherwise M.
- **Règle** : PRODUCT clarity (progress at a glance); density for daily scanning; craft-floor 'real content over decoration'.
- **Effort** : L · **Vérification** : confirmed, The card shows target, dates and the open row, with no progress, as the screenshots show. This needs payload work, so effort L is fair. It is closer to a product improvement than polish.

#### TEMPLATESGOALS-15 · P3 · Create-template page doubles the gutter, nests its own scroller and stretches fields to 1200px

- **Écrans** : /budget-templates/create (both)
- **Observé** : The back arrow and fields start 16px further in than on every other page (desktop x=180 vs 164, mobile 32 vs 16). The two fields are 1196px wide on desktop, a long measure for a name and description. The counter wording differs from the list page for the same fact ('2/5 modèles créés' vs '2 modèle(s) sur 5 maximum', the latter with the clumsy '(s)').
- **Preuve** : .pul-401-captures/templates-goals/template-create-desktop.png; .pul-401-captures/templates-goals/template-create-mobile.png; .pul-401-captures/templates-goals/templates-list-desktop-light.png
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:66,79-84`, `frontend/projects/webapp/src/app/feature/budget-templates/create/components/create-template-form.ts:53-86`, `frontend/projects/webapp/src/app/feature/budget-templates/list/template-list-page.ts:46-57`
- **Actuel** : :host { padding: 1rem } on top of the shell gutter; <div class="flex-1 overflow-auto"> around the form; no max width.
- **Correction** : Remove the :host padding and the inner overflow-auto (the shell owns scroll, per the Responsive Ownership Rule). Constrain the form to max-w-2xl. Reuse the list header (pulpe-page-header) so title and counter align, and use one counter string with ICU plural ('{count, plural, one {# modèle} other {# modèles}} sur {max}').
- **Règle** : Responsive Ownership Rule; spacing rhythm 16/24/32; body measure 65-75ch.
- **Effort** : S · **Vérification** : confirmed, create-template-page.ts has :host padding 1rem and an inner 'flex-1 overflow-auto' wrapper. The gutter offset is visible in the screenshots. The counter wording was not re-checked.

#### TEMPLATESGOALS-18 · P3 · Small consistency gaps: two icon sets for income/expense, emoji in some titles but not others, dead error-snackbar classes, M2 color attribute

- **Écrans** : /budget-templates/details/:id, edit/add line dialog, /budget-templates/create, /savings-goals (both)
- **Observé** : Group headers and pills use trending_up/trending_down, while the 'Nature' select uses arrow_upward/arrow_downward for the same kinds. The list card moves a template's leading emoji into its icon tile, but the detail h1 and the propagation dialog print it inline ('💰 Mois Standard'). Error snackbars use panelClass 'error-snackbar' (no matching style anywhere) or Tailwind bg classes on the snackbar panel, which do not reach the M3 surface (code-checked only). template-propagation-dialog uses color="primary" on a matButton, which M3 ignores.
- **Preuve** : .pul-401-captures/templates-goals/demo-template-add-line-select.png; .pul-401-captures/templates-goals/demo-template-propagation-dialog.png; grep error-snackbar -> only create-template-page.ts:34
- **Code** : `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-lines-grid.ts:132,144`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/edit-template-line-dialog.ts`, `frontend/projects/webapp/src/app/feature/budget-templates/details/template-detail.ts:103`, `frontend/projects/webapp/src/app/feature/budget-templates/create/create-template-page.ts:34`, `frontend/projects/webapp/src/app/feature/savings-goals/list/savings-goals-list-page.ts:134`, `frontend/projects/webapp/src/app/feature/savings-goals/detail/savings-goal-detail-page.ts:1364`, `frontend/projects/webapp/src/app/feature/budget-templates/details/components/template-propagation-dialog.ts:98`
- **Actuel** : Per-feature icon names, emoji regex only in template-card.ts, ad-hoc snackbar panel classes.
- **Correction** : Take the kind icons from one map (FinancialKindDirective / financial-kind-indicator already exists in ui/) everywhere, including select options. Share the emoji split (LEADING_EMOJI_REGEX) via a small pipe so the detail header shows the emoji in the same tonal tile as the card. Add one global .pulpe-snackbar-error using mat.snack-bar-overrides((container-color: var(--mat-sys-error-container), supporting-text-color: var(--mat-sys-on-error-container))) and use it in all three places. Drop color="primary".
- **Règle** : One SVG/icon family per concept; DESIGN 'Do use mat.*-overrides() mixins'; consistency of the same component across screens.
- **Effort** : S · **Vérification** : confirmed, panelClass 'error-snackbar' has no style anywhere. color='primary' sits on a matButton (template-propagation-dialog.ts:98). trending_up and trending_down in template-lines-grid.ts:132/144. Tailwind panelClass on the goal snackbar (savings-goal-detail-page.ts:1364).


### 6.5

#### NETWORTH-SETTINGS-10 · P2 · Mobile net worth header wraps its actions onto a lone row

- **Écrans** : /net-worth (mobile)
- **Observé** : At 390px, « Mon patrimoine » plus the help icon plus the filled « Ajouter » (about 386px) do not fit in 358px. The actions drop to their own right-aligned row and push the hero about 80px down. The asset detail page already solves the same problem with icon-only buttons on mobile.
- **Preuve** : .pul-401-captures/networth-settings/21b-m-nw-full.png; .pul-401-captures/networth-settings/20-m-detail.png
- **Code** : `frontend/projects/webapp/src/app/feature/net-worth/net-worth-page.ts:73`, `frontend/projects/webapp/src/styles.scss:465`
- **Actuel** : pulpe-page-header uses flex-wrap with the full filled button at every width.
- **Correction** : On handset (the layout's isHandset signal, per the Responsive Ownership Rule), move « Ajouter » to a mat-fab (extended or icon) anchored bottom-end above the safe area, as DESIGN.md allows ('dans l'en-tête ou dans un FAB'), and keep only the help icon next to the title.
- **Règle** : DESIGN.md Layout: one primary action, in the header or a FAB; Responsive Ownership Rule
- **Effort** : S · **Vérification** : confirmed, The header actions wrap at 390px, as 21b-m-nw-full.png shows. DESIGN allows a FAB for the primary action.


### 6.6

#### SHELL-SYSTEM-12 · P3 · The /design-system page is not a reference catalogue and has drifted from real usage

- **Écrans** : /design-system (both)
- **Observé** : The page shows only Dashboard Hero (3 states), Budget Financial Overview, Financial Colors and the Typography Scale. It has no buttons (filled, tonal, outlined, text, loading-button), chips, financial pills, state cards, error alert, search bar, breadcrumb, menu, dialog, bottom sheet, form fields, nor the radius, elevation and motion tokens. The real dashboard hero shows an amber 'Il manque pour équilibrer le mois' state that the catalogue lacks, its 'Warning' hero is green, and its own h1 does not follow the page-title pattern.
- **Preuve** : .pul-401-captures/shell-system/d-ds-top.png; .pul-401-captures/shell-system/d-ds-grid.png; .pul-401-captures/shell-system/d-dashboard-light.png
- **Code** : `frontend/projects/webapp/src/app/feature/design-system/design-system-page.ts:31`, `frontend/projects/webapp/src/app/app.routes.ts:160-170`
- **Actuel** : A dev-only page focused on financial colours and the hero.
- **Correction** : Low priority: once the other fixes land, add the missing hero states and the shared ui/ components to the dev page so it can act as a visual reference. Do not block the polish plan on it.
- **Règle** : DESIGN.md Don't: 'recréer un chip, un état vide ou un bouton de chargement déjà présent'. impeccable polish 'establish the system'.
- **Effort** : M · **Vérification** : adjusted, Content claim accurate, but /design-system exists only in dev mode (app.routes.ts:160-170, isDevMode()), so users never see it. Turning it into a full catalogue is internal tooling work, not a user-facing polish defect. Its h1 drift is already covered by SHELL-SYSTEM-3.


## Constats réfutés

- **budget-5** Un pointage ramène parfois la page tout en haut : The cause is not isolated. No code path in page-viewport-scroller.ts or handleToggleCheck writes scrollTop on a toggle, and the auditor's own last five attempts did not reproduce it. I could not re-check it because toggling writes to the shared seed account. Keep it as an investigation lead (Performance recording on a demo account), not as a polish finding.
- **NETWORTH-SETTINGS-13** Button-toggle selection indicator and color are inconsistent : The asset form toggle's check icon and its standard (non-amber) selected fill are a recorded choice: Choices.md 2026-12-12 says the comparison reuses the account form's toggle 'check icon, standard selected fill, no amber', and an amber tint was rejected. A global hideSingleSelectionIndicator default would undo it. The count is also wrong: 6 of 12 groups set the flag, not 6 of 7.
- **dashboard-5** On phones the extended FAB covers row amounts and the undo snackbar covers the FAB : The snackbar-over-FAB part duplicates SHELL-SYSTEM-11. The FAB covering row amounts while scrolling is a documented trade-off: current-month.ts above .fab-button says the extended FAB 'recouvre un peu du contenu en bas de page, ce qui est le prix consenti pour cela'. Collapse-on-scroll would reverse that documented choice without a request. (doublon de SHELL-SYSTEM-11)
- **dashboard-7** Dialog, sheet and tour titles render at Manrope 400, below the Title role : Same root cause as SHELL-SYSTEM-3, and fully fixed by it. The dialog subhead reads --mat-sys-headline-small-weight, the driver popover title reads --mat-sys-title-large-weight (product-tour.css), and the sheet's text-title-large utility reads the same token, so mat.theme-overrides covers every case. The subhead-weight 600 refinement has been folded into SHELL-SYSTEM-3's corrected proposal. (doublon de SHELL-SYSTEM-3)
- **dashboard-9** Route View Transition is a raw crossfade that ghosts both pages : Same issue and same fix as SHELL-SYSTEM-1: the UA crossfade on pulpe-page in styles.scss:322-333. The FAB entrance part is covered by dashboard-4. (doublon de SHELL-SYSTEM-1)

## Points forts à garder

- (entry) Light-mode halo plus entry ambient shadow: calm and on brand. The 24px card radius and centered single card hold across login, signup, forgot, reset, vault and maintenance (d-light-login.png, d-light-forgot.png).
- (entry) ui/step-progress is a solid shared component: completed, active and upcoming states are clear, the last label shortens to 'Budget' on mobile, connector and marker animations sit behind prefers-reduced-motion: no-preference, and step changes scroll back to the top (scrollY 0 after step 1->2), which respects the Scroll Continuity Rule.
- (entry) The forms guide the user well: live password criteria (circle -> green check), a clear PIN mismatch error under the confirm field, a disabled CTA whose label says what is missing ('Dis-nous ton prénom'), and a recovery key dialog that asks you to paste the key back. Keep all of these.
- (dashboard) Dashboard hero: the gradient follows the financial state (green/amber), Manrope 800 tabular amount, a short arrive animation (320ms, emphasized easing, transform/opacity only, motion-safe), and a double focus ring that stays visible on both gradients. Keep it as the signature.
- (dashboard) Check-off row anatomy follows DESIGN.md: only the 44px ring control reacts (centered ripple), the row itself has no fake hover, focus moves to the next toggle, and a named 6s undo snackbar follows. The quick-amount buttons already press at scale(0.96) with a reduced-motion opt-out.
- (dashboard) The reconcile guide is the best-crafted surface in the zone: illustrated bank-vs-Pulpe cards, Manrope headings, a pill page indicator, a footer that stays put across steps, and Skip. The consistent section-header recipe (icon disc, title, count, text action) also makes the page easy to scan.
- (networth-settings) Dark mode keeps its meaning across this zone: the net worth hero turns deep green, the debt pill gets a dark amber container, and the 'Séparé du budget' chips, sankey labels and dialogs all stay readable (shots 42-dark-nw.png, 93-96).
- (networth-settings) The guide dialogs are built with care: the animated scene is aria-hidden, there is a real prefers-reduced-motion fallback (net-worth-intro-dialog.ts:461, separated-guide-dialog.ts:313), and on mobile the actions move to the bottom like the native apps.
- (networth-settings) The net worth section header gets its hover only on hover-capable devices, its keyboard focus ring sits on the whole header (net-worth-section.ts:153-170), and the percentage share has sr-only wording. This is the state-layer quality the rest of the zone should match.
- (shell-system) Accessibility is well thought out in the shell: a skip link, a live region that announces loading states, one global focus ring for buttons and links that reuses the primary colour (styles.scss:487), and the focus returns to the trigger with a visible ring after Escape (seen on the hamburger and user menu).
- (shell-system) The scroll owner follows the same CDK Handset breakpoint in both CSS and JS, including the 600-960px landscape case (styles.scss:48-81, main-layout.ts:588-599). That is the Responsive Ownership rule done right, and nothing broke on mobile or desktop.
- (shell-system) Navigation is coherent across breakpoints: a secondary-container capsule and a filled icon only on the active item, both in the desktop rail and the mobile drawer. Motion tokens (--pulpe-motion-*, --pulpe-ease-*) and the check-off reward with its reduced-motion fallback are a solid base to build the motion system on.
- (templates-goals) The goal detail page is the best-built screen in the zone: tabular-nums across the month timeline, an aria progressbar with a valuetext for both layers, a chart that turns animation off under reduced motion plus an aria-live sentence, StateCard for not-found and error, and a sticky simulator bar that says 'Rien n'est modifié tant que tu n'appliques pas'. Keep it as the reference.
- (templates-goals) Card hovers already use the --pulpe-motion-* / --pulpe-ease-* tokens and an explicit property list (no transition:all). The hovered link stays still while the child card moves, and every hover has a prefers-reduced-motion branch (template-card.ts:106-146, savings-goal-card.ts:160-200).
- (templates-goals) Dialogs are consistent M3: a surface-container-high container from a global mat.dialog-overrides (_dialogs.scss:34-40), a 28px shape, outlined fields with the currency as suffix, a text Annuler next to a filled Enregistrer, and the default M3 scale+fade on open.
- (budget) Couleurs financières sémantiques tenues sur les montants des cartes, du tableau et des pills (revenu bleu, dépense ambre, épargne verte), et bien remappées en sombre; le rouge n'apparaît que pour le déficit global du hero
- (budget) En-tête de la liste conforme à la règle One Primary Action: Ajouter un budget filled, Planifier tonal, exports en icon buttons; la recherche du détail suit la capsule 56px de DESIGN.md
- (budget) La carte grille desktop transitionne des propriétés précises avec les tokens --pulpe-motion-fast / --pulpe-ease-standard et un garde reduced-motion (budget-grid-card.ts:270-295); les menus Material et l'entrée du side sheet sont propres; le snackbar « Pointé · 1'000 CHF » confirme le pointage avec le montant

## Ce que chaque zone n'a pas pu vérifier

- **entry** : Real Apple/Google OAuth round trips (buttons only looked at) ; mcp-consent with a valid pending request (consent form, scope list, PIN step): only the no-request state renders without an MCP client ; reset-password valid-token form (only the invalid-link state renders; the form was read from source) ; enter-vault-code wrong-PIN error and lockout: not triggered on the shared seed account ; recover-vault-code submit and its success/error states ; maintenance while the API is really in maintenance mode, and the force-update gate ; Tablet widths 600-960 px and landscape phones ; complete-profile step 2 add-charges sheet and final submit (not submitted) ; Recovery key dialog in dark mode and on mobile ; Real iOS Safari safe areas (emulation only) ; The orange 'Z' floating button seen on complete-profile, which looks like a dev tool injected into the page: not audited
- **dashboard** : Android beta invite: gated by a PostHog flag in addition to an Android UA, not displayed even with an Android UA; reviewed from code only (same banner recipe as the month recap, consistent) ; What's new toast: lives in layout/whats-new (layout zone), not triggered here ; Red 'budget-over' hero state and the error/retry states of the charts and next-month card: not reachable with the seed or demo data; error blocks judged from code only ; Reconcile dialog step 2 (compare) and the reasons sheet: not reached without entering balances on the shared seed account ; Tag picker and account picker dropdown panels: not opened ; Dark-mode check of the reconcile guide and month recap dialog ; Hero hover and press were not filmed (headless); judged from code ; Cross-zone note for the budget-list auditor: the same December month is a red card on /budget while the dashboard hero shows it amber ('Ton plan, lui, tient'); worth aligning under the Rare Red rule ; An orange 'Z' floating badge in the bottom-right corner (a dev overlay, not app code) overlaps the FAB in every screenshot; ignored
- **networth-settings** : /settings/tags merge/rename dialogs: they do not exist, the page is a read-only list (tags-settings-page.ts has no actions) ; Theme toggle from settings: there is none in the app. ThemeService follows the OS, and forceTheme() is only used on the dev design-system page, so dark mode was judged with prefers-color-scheme emulation ; Asset detail 'bar chart': this build has no chart on the detail page (history list only). The only bar is the ratio bar in the intro dialog. The sankey was seen with only 1 category + 1 debt: multi-category, overdrafts, FX notes, incomplete notice, archived toggle and the negative net worth hero-warning state were not seen ; Submitted flows on the seed account (transfer, rename, delete, password/PIN change, recovery key) were not run. Change-password and verify-recovery-key dialogs were not opened ; Dialog close (exit) timing: the CDP slow-down did not catch the close frames, so exit-vs-enter durations are unmeasured ; Tags page on mobile and in dark mode, and connections with an active connection, were not captured ; Touch targets: only the row and section menu buttons were checked (40px visible, Material 48px touch target)
- **shell-system** : A real 404 page: none exists, app.routes.ts:174 redirects ** to /welcome, which forwards a logged-in user to /dashboard ; Early-adopter badge and dialog rendered (seed account is not an early adopter): judged from code only ; What's-new toast, feedback dialog and logout confirmation (logout from the menu signs out directly, local scope, no dialog) ; State card, error alert, search bar, financial pills, chips and breadcrumb were only seen inside other zones' pages, not exercised one by one (all their states, long text) ; Snackbar and tooltip in dark mode; dialogs in dark mode ; Tablet/landscape range 600-960px where the scroll owner switches ; Safari/Firefox View Transition behaviour (headless Chromium only) ; Frame-time / jank profiling: no performance trace was recorded ; Mobile breadcrumb sticky bar under the toolbar (needs a nested route on mobile) ; The detector's feature-level hits (vault code, reconcile guide, onboarding preview, net-worth row) belong to other zones and were not checked in context
- **templates-goals** : Applying a template while creating a budget (budget-creation flow, other zone) ; Goal plan apply dialog and goal generation stop dialog (need a changed plan; not opened) ; Pointing/contributions from the month timeline and withdrawals: not triggered (seed account is shared; demo goal had no plan) ; Error snackbar visuals (only code-checked: classes look ineffective) ; Keyboard-only focus walk of cards, menus and dialogs ; Tablet widths (600-1024) and dark mode on mobile ; Reduced-motion runtime capture (checked in code only: FAB, cards, progress bar, chart all have a reduced-motion branch) ; Savings goal picker inside the budget and current-month dialogs (other zones)
- **budget** : Section compte séparé: aucune ligne séparée dans le seed de décembre 2026 même avec le flag net_worth, jamais affichée (relu le code seulement) ; Formulaire d'édition d'une transaction allouée, import de relevé, occurrences lissées, retrait d'épargne, menu Supprimer le mois (mois futur): non ouverts ; Évolution par tag avec données (seul l'état vide vu) ; Parcours clavier complet et anneaux de focus sur chaque contrôle; seuls le focus de retour sur la carte et le bouton Annuler ont été vus ; Cause racine du retour en haut de page après un pointage (intermittent, non reproduit sur les 5 derniers essais) ; Appareils tactiles réels et safe areas iOS (émulation seulement) ; Le bouton orange Z en bas à droite est un outil de dev, ignoré

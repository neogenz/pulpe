---
objective: "Les fenêtres de saisie se lisent d'un coup d'œil : un résumé des effets en colonnes avec −X et +X, un bouton qui inverse De et Vers, une ligne visible quand du contenu est caché au défilement, et le détail d'un élément du patrimoine déjà chargé au clic, sur le web puis sur iOS et Android pour le résumé et le virement."
status: implemented
---

# Plan: PUL-409 — Fenêtres de saisie plus lisibles

Source : [PUL-409](https://linear.app/pulpe/issue/PUL-409), plus les décisions de Maxime transmises le 2026-12-15 (rendu du résumé, piège de l'inversion, directive d'ombre, préchargement à la demande). Branche partie de `origin/main` `a2a08ab6d`.

Ordre imposé : web d'abord (phases 1 à 5), Maxime teste la preview Vercel et valide le rendu clair et sombre du résumé, puis iOS (phase 6) et Android (phase 7) sur la même branche, une seule PR. Un commit local par phase validée.

## Phases

| #   | Phase                                    | File                         | Depends on |
| --- | ---------------------------------------- | ---------------------------- | ---------- |
| 1   | Web : résumé des effets en colonnes      | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Web : inversion De/Vers et « Compté dans » | [`phase-2.md`](./phase-2.md) | 1          |
| 3   | Web : ligne au défilement des fenêtres   | [`phase-3.md`](./phase-3.md) | none       |
| 4   | Web : préchargement du détail patrimoine | [`phase-4.md`](./phase-4.md) | none       |
| 5   | Web : vérification, PR brouillon, validation de Maxime | [`phase-5.md`](./phase-5.md) | 1, 2, 3, 4 |
| 6   | iOS : résumé et virement                 | [`phase-6.md`](./phase-6.md) | 5          |
| 7   | Android : résumé et virement             | [`phase-7.md`](./phase-7.md) | 5          |
| 8   | Vérification finale et PR prête à relire | [`phase-8.md`](./phase-8.md) | 6, 7       |

## External sources

| URL | What it settled |
| --- | --------------- |
| none | Les deux points incertains ont été tranchés dans les sources installées, voir Decisions. |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| Regression | Moyen. `movement-effect-block.spec.ts` (16 tests) lit le texte des lignes « Nom : avant → après » et la classe `text-pulpe-amber` : le nouveau rendu en colonnes change ces assertions. Les 6 fenêtres qui utilisent le bloc gardent leurs entrées. `transfer-form-dialog.spec.ts` (1184 lignes) couvre déjà l'échange quand on choisit l'ancien « Vers » dans « De » (CA4) : le bouton réutilise ce chemin. | 1, 2 |
| Runtime | Le préchargement appelle `GET /assets/:id/history` au survol : une requête lourde par élément survolé, au plus une toutes les 30 s par élément grâce au contrôle de fraîcheur. Non vérifié sur la charge réelle du serveur. | 4 |
| Architecture | Nouveau helper partagé dans `core/asset` (clé et chargeur du premier page de l'historique), lu par `AssetHistoryStore` et par la ligne d'élément. Nouvelle directive dans `ui/`. Aucune frontière de couche franchie. | 3, 4 |
| Documentation | Aucune doc produit ne décrit le rendu du résumé ni l'ombre des fenêtres ; rien à changer. Les textes nouveaux suivent `docs/I18N.md`. | none |
| Contributor checks | `pnpm quality` à la racine (lefthook, `turbo quality`, lexique), `ng build` (seul à typer les templates), `ng test`, puis iOS `xcodebuild test` et Android `pnpm --filter android quality`. | 5, 8 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/05-workflows-and-processes/posthog-privacy.md` | Chaque solde et variation affichés gardent `ph-no-capture`. |
| `.claude/rules/03-frameworks-and-libraries/webapp-currency-formatting.md` | Les montants passent par `formatEffectFigure` / `formatAmountNumber` : centimes seulement s'ils existent. |
| `.claude/rules/03-frameworks-and-libraries/transloco-i18n.md` | Chaque nouvelle clé dans les 4 catalogues, `fr.json` d'abord. |
| `.claude/rules/06-templates-and-models/design-system.md` | Jetons existants seulement : `rounded-panel`, `border-outline-variant`, `text-financial-negative`. |
| `.claude/rules/03-frameworks-and-libraries/material-tailwind-integration.md` | Surcharges Material dans `styles/*.scss`, jamais `::ng-deep`. |
| `AGENTS.md` racine, « Scope Discipline » | Au-delà d'environ 300 lignes nettes, s'arrêter et proposer un découpage : estimation donnée à la phase 5. |

## Decisions

| Decision | Why |
| -------- | --- |
| La variation −X/+X est calculée dans le bloc (`after − before` du compte), pas dans le calculateur partagé | Le calculateur et son jumeau Swift restent intacts : aucune formule ne change, seule la présentation. |
| Le préchargement lit `cache.get(key)?.fresh` avant `cache.prefetch` et attrape son erreur | Lu dans `frontend/node_modules/ngx-ziflux` 0.2.0 : `prefetch` passe par le même registre en vol que `cachedResource` (un clic pendant le chargement rejoint la requête), mais refait la requête à chaque appel et sa promesse rejette en cas d'échec. |
| La ligne du haut est une bordure de `mat-dialog-content`, celle du bas la bordure transparente existante de `mat-dialog-actions` | Lu dans `@angular/material` 22 (`fesm2022/dialog.mjs`) : `.mat-mdc-dialog-actions` a `border-top: 1px solid transparent`, le titre n'a qu'une marge de 1px. La bordure d'un conteneur qui défile reste fixe. |

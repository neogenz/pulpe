---
status: pending
---

# Instruction: Phase 5 — Web : menu d'un compte (compte par défaut, Archiver, Supprimer)

## Architecture projection

```txt
.
├── docs/
│   └── BUSINESS_RULES.md ✏️
└── frontend/
    └── projects/
        └── webapp/
            ├── public/
            │   └── i18n/
            │       ├── fr.json ✏️
            │       ├── en.json ✏️
            │       ├── de.json ✏️
            │       └── it.json ✏️
            └── src/
                └── app/
                    └── feature/
                        └── net-worth/
                            ├── net-worth-page.ts ✏️
                            ├── net-worth-page.spec.ts ✏️
                            ├── components/
                            │   ├── default-account-dialog.ts ✅
                            │   ├── default-account-dialog.spec.ts ✅
                            │   ├── net-worth-asset-row.ts ✏️
                            │   └── net-worth-asset-row.spec.ts ✏️
                            └── services/
                                ├── net-worth-dialog.service.ts ✏️
                                └── net-worth-dialog.service.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Compte de test avec un compte courant qui peut être par défaut et ne l'est pas, un compte par défaut, un compte séparé (jamais par défaut) | page Mon patrimoine chargée | browser |
| Happy path | Menu du compte courant → « Utiliser par défaut… » → « Utiliser par défaut » | fenêtre avec la mini fenêtre « Ajouter une dépense » animée ; confirmer écrit `defaultAccountId` (`user_default_account`), le badge « Par défaut » apparaît (CA28, CA29) | browser |
| Happy path | Clic sur le badge « Par défaut » → « Ne plus utiliser par défaut » | même fenêtre, bouton principal de retrait ; confirmer retire le compte par défaut, badge disparu ; Réglages montre « Aucun » (CA30) | browser |
| Happy path | Menu → « Archiver » | sous-texte lu avant le clic ; message en bas « {nom} est dans les archives. » avec « Annuler » (CA31, CA32) | browser |
| Edge case | Archiver le compte par défaut puis « Annuler » | compte désarchivé et de nouveau par défaut (badge et Réglages) (CA32) | browser |
| Edge case | `prefers-reduced-motion: reduce` | la mini fenêtre montre directement « Pris sur » rempli et entouré (CA29) | browser |
| Edge case | Écriture refusée (réseau coupé) en confirmant, en annulant l'archivage | message d'erreur existant de la page (`#attempt`), aucun état faux affiché | browser |
| Edge case | « Supprimer » | sous-texte « Disparaît avec tout son historique. », confirmation de suppression inchangée, y compris « Archiver plutôt » d'un compte séparé (CA31, CA33) | browser |
| Teardown | Remettre le compte par défaut d'origine dans Réglages, désarchiver ce qui a été archivé | compte de test dans son état de départ | browser |

## Wireframe

```txt
┌──────────────────────────────────────────┐
│ (1) Compte courant          [Par défaut]  │
│                                  [⋮]      │
│   ┌──────────────────────────────────┐   │
│   │ (2) Utiliser par défaut…          │   │
│   │ (3) Archiver                      │   │
│   │     Ne compte plus dans ta fortune.│  │
│   │     Tu le retrouves dans Archives. │  │
│   │ (3) Supprimer                     │   │
│   │     Disparaît avec tout son        │  │
│   │     historique.                    │  │
│   └──────────────────────────────────┘   │
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ (4) ┌──────────────────────────────────┐ │
│     │ Ajouter une dépense               │ │
│     │ Montant ……                        │ │
│     │ Pris sur [ Compte courant ]  ◯    │ │
│     └──────────────────────────────────┘ │
│ (5) Quand tu ajoutes une dépense ou une   │
│     épargne, Pulpe met ce compte dans     │
│     Pris sur. Tu peux toujours le changer.│
│ (6)        [Annuler] [Utiliser par défaut]│
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ (7) Compte courant est dans les archives. │
│                               [Annuler]   │
└──────────────────────────────────────────┘
```

1. Ligne d'un compte ; le badge « Par défaut » est un bouton frère du bouton d'ouverture (réponse de Maxime à Q2).
2. Entrée unique pour un compte qui peut être par défaut et ne l'est pas ; plus d'étoile ni de « Ne plus utiliser par défaut ».
3. Deuxième ligne sous Archiver et Supprimer, en texte secondaire.
4. Mini fenêtre « Ajouter une dépense » animée : « Pris sur » se remplit avec le nom du compte, puis s'entoure.
5. Texte d'explication de CA29.
6. « Annuler » et le bouton principal (« Utiliser par défaut », ou « Ne plus utiliser par défaut » quand la fenêtre est ouverte depuis le badge).
7. Message en bas après Archiver, avec « Annuler ».

## Tasks to do

### `1)` Créer la fenêtre « compte par défaut » animée (CA29, CA30)

> Une fenêtre montre l'effet du compte par défaut avant de le choisir ou de le retirer.

1. Créer `feature/net-worth/components/default-account-dialog.ts` : données `{ accountName: string; mode: 'set' | 'unset' }`, résultat `true` si confirmé ; illustration `aria-hidden` d'une mini fenêtre « Ajouter une dépense » (titre repris de la clé du formulaire d'ajout s'il existe, sinon nouvelle clé), « Pris sur » (clé existante `labelSaving` / `drawnFrom`, à choisir selon le texte « Pris sur » du formulaire d'ajout) qui se remplit avec le nom du compte puis s'entoure (animations CSS avec `--pulpe-motion-*`, état final direct sous `prefers-reduced-motion: reduce`) ; texte de CA29 ; boutons « Annuler » (`common.cancel`) et principal selon `mode`.
2. `NetWorthDialogService.confirmDefaultAccount(asset, mode)` ouvre cette fenêtre avec la configuration plein écran sur téléphone utilisée par les autres dialogues du service.
3. `default-account-dialog.spec.ts` : texte, libellé du bouton principal selon `mode`, résultat `true` / `undefined`, illustration `aria-hidden`, état final en mouvement réduit ; `net-worth-dialog.service.spec.ts` : ouverture et résultat.

### `2)` Menu et badge de la ligne d'un compte (CA28, CA30, CA31)

> Le menu propose « Utiliser par défaut… », explique Archiver et Supprimer, et le badge rouvre la fenêtre.

1. `net-worth-asset-row.ts:202-216` : une seule entrée `@if (canBeDefault() && !isDefault())` « Utiliser par défaut… » qui émet `setDefault` ; supprimer l'entrée « Ne plus utiliser par défaut » et l'icône étoile ; l'événement `unsetDefault` est émis par le badge.
2. Badge « Par défaut » (`net-worth-asset-row.ts:89-93`) : bouton frère du bouton d'ouverture (règle du fichier ligne 64), placé à côté du nom par la grille de la ligne, `aria-label` explicite (nouvelle clé, proposition « Compte par défaut, changer »), qui émet `unsetDefault` ; disposition validée par Maxime (Q2).
3. Sous « Archiver » et « Supprimer », une deuxième ligne de texte secondaire (`text-body-small text-on-surface-variant`) avec les textes exacts de CA31 (nouvelles clés `netWorth.menu.archiveHint`, `netWorth.menu.deleteHint`) ; « Utiliser par défaut… » remplace la valeur de `netWorth.menu.setDefault` ; `netWorth.menu.unsetDefault` reste pour le bouton de la fenêtre.
4. `net-worth-asset-row.spec.ts` : entrées du menu selon `isDefault` / `canBeDefault`, absence de « Ne plus utiliser par défaut » dans le menu, badge bouton avec nom accessible qui émet `unsetDefault`, sous-textes exacts ; tests existants du menu adaptés.

### `3)` Brancher la page : confirmation et annulation de l'archivage (CA29, CA30, CA32)

> Confirmer change le compte par défaut ; « Annuler » après un archivage remet le compte et son rôle.

1. `net-worth-page.ts:564-572` : `setDefault` / `unsetDefault` ouvrent `confirmDefaultAccount` et n'écrivent (`#settings.setDefaultAccount`) qu'après confirmation.
2. `net-worth-page.ts:541-548` : pour `archive`, retenir `wasDefault = defaultAccountId() === asset.id` avant l'écriture, puis ouvrir un `MatSnackBar` (nouvelle injection dans la page) « {nom} est dans les archives. » (nouvelle clé `netWorth.archivedNotice`, nom passé en paramètre) avec l'action `common.undo` ; l'action appelle `store.setArchived(asset.id, false)` puis, si `wasDefault`, `#settings.setDefaultAccount(asset.id)`, chacun via `#attempt`. `unarchive` et « Archiver plutôt » de la confirmation de suppression restent comme aujourd'hui.
3. `docs/BUSINESS_RULES.md:87` : ajouter que « Annuler » juste après l'archivage désarchive et remet le compte par défaut depuis l'app (le serveur ne le rend toujours pas au désarchivage).
4. `net-worth-page.spec.ts` : confirmer écrit, annuler n'écrit rien, badge → retrait, message d'archivage et « Annuler » qui désarchive et rend le rôle par défaut, échec qui passe par `#attempt` ; Réglages inchangé (`settings-page.ts:622` non touché).

### `4)` Vérifier et commiter

> Le menu se comprend avant de cliquer, sans régression sur Archives, suppression et Réglages.

1. Textes FR de la fenêtre, du badge, des sous-textes et du message : `slopcheck --strict` zéro BLOCK ; 4 langues, `catalog-parity.spec.ts` vert.
2. Lancer les specs de `net-worth-page`, `net-worth-asset-row`, `default-account-dialog`, `net-worth-dialog.service`, `account-deletion-dialog`, `pnpm quality` et `cd frontend && pnpm exec playwright test e2e/tests/features/net-worth.spec.ts`.
3. Jouer CA28 à CA32 et la partie Mon patrimoine de CA33 (désarchivage depuis « Voir les archives », suppression d'un compte séparé avec mouvements, compte par défaut dans Réglages et préremplissage de « Pris sur ») dans l'app locale, 1280×800 et 375×812, clair et sombre, mouvement réduit.
4. Commit local unique, sans push : `feat(webapp): menu d'un compte avec compte par défaut expliqué et archivage annulable (PUL-398)`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | CA29 : la fenêtre montre la mini fenêtre « Ajouter une dépense » où « Pris sur » se remplit avec le nom du compte puis s'entoure, le texte exact, « Utiliser par défaut » et « Annuler », et l'état final direct en mouvement réduit. |
| 2 | CA28, CA30, CA31 : le menu d'un compte éligible propose « Utiliser par défaut… » et plus « Ne plus utiliser par défaut » ; le badge est un bouton nommé qui rouvre la fenêtre en mode retrait ; les sous-textes d'Archiver et Supprimer sont exacts. |
| 3 | CA29, CA30, CA32 : confirmer rend le compte par défaut et montre le badge, retirer l'enlève sans toucher Réglages, et après Archiver le message « {nom} est dans les archives. » avec « Annuler » désarchive et rend le rôle par défaut. |
| 4 | CA33 (partie Mon patrimoine) inchangé, textes en 4 langues, specs, e2e et `pnpm quality` verts, captures prises, un seul commit local. |

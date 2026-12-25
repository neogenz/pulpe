---
status: done
---

# Instruction: Entrée : bienvenue, connexion, mot de passe, code, clé

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    ├── maestro/
    │   └── onboarding.yaml  ✏️
    ├── jest.setup.js  ✏️
    └── src/
        ├── app/
        │   ├── (auth)/forgot-password.tsx  ✏️
        │   ├── (auth)/sign-in.tsx  ✏️
        │   ├── (vault)/vault-recover.tsx  ✏️
        │   ├── (vault)/vault-setup.tsx  ✏️
        │   ├── (vault)/vault-unlock.tsx  ✏️
        │   └── reset-password.tsx  ✏️
        ├── core/
        │   ├── auth/
        │   │   └── reset-password-route.spec.tsx  ✏️
        │   ├── i18n/
        │   │   ├── phase3-pre-main-i18n.spec.ts  ✏️
        │   │   ├── settings-security-recovery-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   ├── ui/
        │   │   ├── action-button.spec.tsx  ✏️
        │   │   ├── action-button.tsx  ✏️
        │   │   ├── disc-control.tsx  ✅
        │   │   ├── entry-disc.tsx  ✅
        │   │   ├── entry-error.tsx  ✅
        │   │   ├── entry-parts.spec.tsx  ✅
        │   │   ├── entry-zone.tsx  ✅
        │   │   ├── google-mark.tsx  ✅
        │   │   ├── sheet-page-header.tsx  ✅
        │   │   ├── sheet-parts.tsx  ✏️
        │   │   ├── sheet.spec.tsx  ✏️
        │   │   ├── tagged-text.spec.ts  ✅
        │   │   ├── tagged-text.ts  ✅
        │   │   ├── theme.spec.ts  ✏️
        │   │   └── theme.ts  ✏️
        │   └── vault/
        │       └── vault-routes.spec.tsx  ✏️
        ├── features/
        │   ├── account/
        │   │   └── components/
        │   │       └── verify-recovery-key-sheet.tsx  ✏️
        │   ├── current-month/components/reconcile-accounts-sheet.spec.tsx  ✏️
        │   ├── templates/components/template-line-sheet.spec.tsx  ✏️
        │   └── onboarding/
        │       ├── components/
        │       │   ├── legal-consent.spec.tsx  ✅
        │       │   ├── legal-consent.tsx  ✏️
        │       │   └── onboarding-budget-ring.tsx  ✏️
        │       └── steps/
        │           ├── pin-setup-step.tsx  ✏️
        │           ├── registration-step.tsx  ✏️
        │           └── welcome-step.tsx  ✏️
        └── ui/
            ├── pin-pad.spec.tsx  ✏️
            ├── pin-pad.tsx  ✏️
            ├── pin-screen.spec.tsx  ✏️
            ├── pin-screen.tsx  ✏️
            ├── recovery-key-notice.spec.tsx  ✏️
            └── recovery-key-notice.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | App installée sans session, backend local, compte de test du seed | L'écran de bienvenue s'affiche | system |
| Happy path   | Ouvrir l'app | Bienvenue sur un fond vert forêt en dégradé rond : logo, anneau « Disponible 2’590.50 », trois étiquettes penchées, titre blanc « Ton mois, prévu d'avance. » en Poppins, boutons blancs, lien « J'ai déjà un compte », texte légal | system |
| Happy path   | « J'ai déjà un compte », se connecter | En-tête vert forêt avec « Content de te revoir » en Poppins blanc, puis une zone papier arrondie : champs avec cadre, œil sur le mot de passe, « Mot de passe oublié ? » sous le champ, bouton « Se connecter », Google, « Créer un compte » | system |
| Happy path   | Saisir le code | « Bonjour, Léa » en Poppins avec son avatar, quatre points, clavier de touches rondes blanches à chiffres Poppins, « Se déconnecter » en haut, « Code PIN oublié ? » en bas | system |
| Happy path   | Créer un code sur un compte neuf, puis noter la clé | « Étape 1 sur 2 », « Choisis ton code PIN », puis « Confirme ton code » ; la clé s'affiche en groupes de quatre, « Copier la clé », bandeau ocre, « J'ai noté ma clé » | system |
| Edge case    | Mauvais mot de passe | Message rouge sous le champ : « E-mail ou mot de passe incorrect. Vérifie-les, ou choisis un nouveau mot de passe. » | system |
| Edge case    | Mauvais code | Les quatre points vides cerclés de rouge, « Ce code ne semble pas correct. Réessaie. » | system |
| Edge case    | « Mot de passe oublié ? », envoyer, puis ouvrir un lien expiré, puis un lien valide | Les quatre écrans ressemblent à `Mdp-oublie`, `Mdp-envoye`, `Mdp-lien-expire` (avec « Demander un nouveau lien »), `Mdp-nouveau` (critères en direct) | system |
| Edge case    | « Code PIN oublié ? » | L'écran ressemble à `Pin-recuperation` : champ de clé en chasse fixe avec son compte de caractères, carte « Les étapes », « Contacter le support » | system |
| Edge case    | Vérifier sa clé depuis Sécurité | La feuille ressemble à `Cle-verifier`, avec le compte « 52 caractères sur 52 » | system |
| Edge case    | Empreinte digitale disponible | La touche d'empreinte reste dans le clavier, fonction Android sans planche | system |
| Edge case    | Taille de texte 1.3, petit écran | Le clavier du code tient à l'écran, sans défilement | system |
| Edge case    | `maestro test maestro/login-vault.yaml maestro/vault-resume.yaml maestro/onboarding.yaml` | Les trois passent avec les textes mis à jour ; `vault-unlock`, `vault-setup`, `sign-in-*` répondent | cli |
| Teardown     | Se déconnecter ; remettre le code du compte de test s'il a changé | Compte comme avant | system |

## Wireframe

```txt
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ (1) ░ vert forêt ░░░ │ │ (1) ░ vert forêt ░░░ │ │ (5) Se déconnecter   │
│      pulpe           │ │ ←  Content de te     │ │        (L)           │
│   ( Disponible )     │ │    revoir            │ │ (6) Bonjour, Léa     │
│   (  2’590.50  )     │ ├──────────────────────┤ │     ○ ○ ○ ○          │
│ (2) Ton mois, prévu  │ │ (4) ┌ E-mail ──────┐ │ │ (7) (1) (2) (3)      │
│     d'avance.        │ │     └──────────────┘ │ │     (4) (5) (6)      │
│ (3) [ Google ]       │ │     ┌ Mot de passe ┐ │ │     (7) (8) (9)      │
│     [ S'inscrire ]   │ │     └──────────────┘ │ │         (0)  ⌫       │
│     J'ai déjà un     │ │     [ Se connecter ] │ │ (8) Code PIN oublié ?│
│     compte           │ │                      │ │                      │
└──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```

1. Zone vert forêt en dégradé rond, propre à l'entrée ; plein écran sur Bienvenue, en-tête sur Connexion.
2. Titre blanc en Poppins ExtraBold 36.
3. Boutons : Google en blanc, inscription par e-mail translucide, lien de connexion ; pas de bouton Apple sur Android.
4. Zone papier arrondie avec les champs, qui gardent leur cadre.
5. « Se déconnecter » en lien, en haut à droite.
6. Avatar, salut en Poppins Bold 28, quatre points à remplissage encre.
7. Touches rondes blanches à ombre, chiffres Poppins SemiBold 30.
8. Lien d'oubli en bas.

## Tasks to do

### `1)` Bienvenue et Connexion

> Les deux écrans d'entrée retrouvent leur zone vert forêt.

1. Ajouter à `theme.ts` les couleurs du dégradé vert forêt relevées sur `Bienvenue`, et les tester dans `theme.spec.ts`.
2. Dans `welcome-step.tsx`, dessiner le fond en dégradé rond (Skia, déjà utilisé par l'anneau), le logo et le mot « pulpe », l'anneau « Disponible 2’590.50 · CHF · novembre » (`onboarding-budget-ring.tsx`), les trois étiquettes de la planche (« Loyer 1’850 », « Migros pointé 84.30 », « Montants chiffrés »), le titre blanc, les boutons ; pas de bouton Apple.
3. Prendre le texte de la planche, « S'inscrire avec email », et le changer dans `onboarding.yaml` dans le même commit ; « J'ai déjà un compte », que lit `login-vault.yaml`, est déjà celui de la planche.
4. Dans `legal-consent.tsx`, prendre le texte légal de la planche, liens soulignés.
5. Dans `sign-in.tsx`, composer l'en-tête vert forêt (flèche de retour blanche, logo, « Content de te revoir », sous-titre) et la zone papier arrondie ; « Mot de passe oublié ? » sous le champ et son erreur ; message d'erreur de la planche ; Google en bouton blanc ; garder `sign-in-email`, `sign-in-password`, `sign-in-submit` et les libellés « Afficher le mot de passe » et « Masquer le mot de passe ».

### `2)` Mot de passe oublié et nouveau mot de passe

> Quatre écrans, en pages, avec le contenu des planches.

1. Dans `forgot-password.tsx`, suivre `Mdp-oublie` (texte à la première personne, la phrase de réassurance sous le champ) et `Mdp-envoye` (disque vert pâle, « E-mail envoyé », l'adresse en gras dans la phrase, « Rien reçu ? Regarde dans tes spams. », bouton secondaire).
2. Dans `reset-password.tsx`, suivre `Mdp-lien-expire` (disque ocre pâle, « Ce lien n'est plus valable », bouton « Demander un nouveau lien » qui ouvre l'écran d'oubli existant, « Retour à la connexion ») et `Mdp-nouveau` (l'adresse dans la phrase, œil, critères en direct avec `PASSWORD_CRITERIA`, « Confirme-le », bouton désactivé tant que la saisie n'est pas valide).
3. Les états sans planche de `reset-password.tsx` (préparation, réussite, erreur de sécurité) prennent le même disque et le même titre Poppins.
4. Adapter `reset-password-route.spec.tsx`.

### `3)` Code PIN

> Cinq planches sur un seul écran et un seul clavier.

1. Dans `pin-pad.tsx`, passer les touches en cercles blancs à ombre, chiffres au rôle Poppins SemiBold 30 ; points à bord de 2 et remplissage encre ; en erreur, quatre points vides cerclés de rouge et le message de la planche en rouge. La touche d'effacement et l'emplacement de l'empreinte restent.
2. Dans `pin-screen.tsx`, placer « Se déconnecter » en lien en haut à droite, le titre au rôle Poppins Bold 28, l'étape en gris, et le lien du bas ; garder le recentrage au clavier testé par `pin-screen.spec.tsx`.
3. Dans `vault-unlock.tsx`, suivre `Pin-saisie` et `Pin-erreur` : avatar à l'initiale, « Bonjour, %{name} », « Code PIN oublié ? » ; garder `vault-unlock`.
4. Dans `vault-setup.tsx` et `pin-setup-step.tsx`, suivre `Pin-creation` et `Pin-confirmation` : « Choisis ton code PIN », le texte long, « Ensuite, je te donne ta clé de récupération. », « Saisis-le une deuxième fois. », « Revenir à l'étape 1 » ; garder `vault-setup`.
5. Dans `vault-recover.tsx`, suivre `Pin-recuperation` : disque, « Code oublié ? », champ de clé en chasse fixe avec son compte de caractères, carte « Les étapes » à trois lignes, bouton désactivé tant que la clé est incomplète ; la deuxième page (nouveau code), sans planche, reprend l'écran de création.
6. Adapter `pin-pad.spec.tsx` (message et couleur d'erreur), `pin-screen.spec.tsx`, `vault-routes.spec.tsx`, et dans `onboarding.yaml` le texte « Crée ton code à 4 chiffres ».

### `4)` Clé de récupération

> La clé se présente et se vérifie comme sur les planches.

1. Dans `recovery-key-notice.tsx`, suivre `Cle-presentation` dans la fenêtre non fermable existante : disque, « Ta clé de récupération » en Poppins, clé en groupes de quatre sur quatre colonnes en chasse fixe, « Copier la clé », « La copie s'efface après 2 minutes. », bandeau ocre pâle avec le texte de la planche, bouton « J'ai noté ma clé » (texte lu par Maestro, gardé).
2. La fenêtre d'échec de création de la clé, sans planche, prend la forme de `ConfirmAlert`.
3. Dans `verify-recovery-key-sheet.tsx`, suivre `Cle-verifier` : titre « Vérifier ma clé », champ en chasse fixe, légende « Tirets facultatifs… », bandeau vert pâle « %{count} caractères sur %{total}, tu peux vérifier. ».
4. Ne pas construire `Cle-consentement` (l'app crée la clé sans demander) ni `Privacy` (Android masque l'aperçu avec `FLAG_SECURE`, sans écran à dessiner) ; l'écrire dans le commit.
5. Adapter `recovery-key-notice.spec.tsx`, `phase3-pre-main-i18n.spec.ts` et `settings-security-recovery-i18n.spec.ts`, qui lit `verify-recovery-key-sheet.tsx`.

### `5)` Textes et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter ou changer dans les quatre catalogues les textes des treize planches qui diffèrent, dont les étiquettes de Bienvenue, l'erreur de connexion, les quatre écrans de mot de passe, « Choisis ton code PIN », « Code PIN oublié ? », « Ce code ne semble pas correct. Réessaie. », « Code oublié ? », « Les étapes » et ses trois lignes, les textes de la clé ; garder « biométrie » là où la planche écrit « Face ID » ; retirer les clés sans appel.
2. Dans `android/DESIGN.md`, décrire la zone vert forêt de l'entrée, le clavier du code et la présentation de la clé.

### `6)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-9/`, à côté du rendu de la planche : `Bienvenue`, `Connexion`, `Mdp-oublie`, `Mdp-envoye`, `Mdp-lien-expire`, `Mdp-nouveau`, `Pin-creation`, `Pin-confirmation`, `Pin-saisie`, `Pin-erreur`, `Pin-recuperation`, `Cle-presentation`, `Cle-verifier`, en clair, et la saisie du code en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts, dont `Cle-consentement` et `Privacy` non construites.

### `7)` Pièces partagées que les planches imposent

> Ce que le plan ne prévoyait pas et que les treize planches demandent à plusieurs écrans.

1. Écrit avant de coder : les écrans d'entrée partagent une zone vert forêt (`entry-zone.tsx`), une commande ronde (`disc-control.tsx`), un disque d'icône (`entry-disc.tsx`), une erreur rouge (`entry-error.tsx`), la marque Google (`google-mark.tsx`) et un en-tête de page à croix (`sheet-page-header.tsx`) ; les phrases traduites à morceaux marqués passent par `tagged-text.ts` (liens du texte légal, adresse en gras).
2. Le bouton principal désactivé des planches est le même vert à 45 % : `ActionButton` le dessine ainsi pour tous les écrans (`EMPHASIS.faded`), et `sheet-parts.tsx` porte le champ en chasse fixe (`isMonospace`).
3. `pin-pad.tsx` réduit la touche, jamais sous 52, quand l'écran est court ou le texte grand (`padMetrics`) ; `sheet.spec.tsx` sait que le clavier du code n'a pas de champ.
4. `jest.setup.js` ajoute au simulacre de Skia les dégradés que ces pièces dessinent.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Les captures ressemblent à `Bienvenue` et `Connexion`, sans bouton Apple ; se connecter et s'inscrire marchent comme avant |
| 2    | Les quatre captures ressemblent à `Mdp-oublie`, `Mdp-envoye`, `Mdp-lien-expire`, `Mdp-nouveau` ; « Demander un nouveau lien » ouvre l'écran d'oubli ; `reset-password-route.spec.tsx` passe |
| 3    | Les cinq captures ressemblent aux planches du code ; un mauvais code affiche quatre points cerclés de rouge ; `pin-pad.spec.tsx` et `vault-routes.spec.tsx` passent |
| 4    | Les captures ressemblent à `Cle-presentation` et `Cle-verifier` ; la copie s'efface toujours après deux minutes (`recovery-key-notice.spec.tsx` passe) |
| 5    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe ; `android/DESIGN.md` décrit l'entrée |
| 6    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les treize paires capture et planche existent ; les parcours `login-vault`, `vault-resume` et `onboarding` passent |
| 7    | `tagged-text.spec.ts`, `entry-parts.spec.tsx`, `legal-consent.spec.tsx`, `action-button.spec.tsx` (pilule désactivée à 45 %) et `pin-pad.spec.tsx` (`padMetrics`) passent ; chacun échoue quand sa règle est cassée une fois |

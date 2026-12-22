# Challenge: PUL-389 « Séparer un nouveau compte de mon budget », branche `feat/pul-388-comptes-separes` à `2c824c3cc`

## Round 1

Aim: un compte séparé ne fait bouger que sa valeur, et aucun « Disponible à dépenser », report ou résultat de mois (serveur, apps neuves, apps installées) ne compte ses mouvements, sur une base qui porte les stories 2 à 6.

### Deal breakers

- iOS retient les comptes séparés sans jamais en oublier un : je crée « Chantier Dupont » séparé, je le remets sur « oui » (le formulaire de modification le propose, CA1), j'ajoute « Menuisier » 5 000 dessus. Le serveur et le web le comptent (disponible 1 000) ; iOS le range dans une section « Chantier Dupont » et affiche 6 000 jusqu'au prochain lancement. Evidence `ios/Pulpe/Domain/Store/MonthMovements.swift:47` (le rechargement fusionne `knownAccounts`) et `:71-76` (`knowing` ne fait qu'ajouter), `CurrentMonthStore.swift:88-92` et `:426-431`, `BudgetDataStore.swift:143,168` ; aucun test ne retire un compte. Story 2 (CA4, CA8) passe par ce chemin à chaque changement de côté → `knowing` retire les comptes chargés qui ne sont plus séparés, et le rechargement part des sections envoyées plus des comptes séparés chargés, pas de `month.accountNames` ; un test « remis dans le budget ».

### To decide

- La branche n'est pas livrable entre la story 1 et la story 2 : le réglage s'affiche sur un compte qui a déjà des mouvements, et supprimer un compte séparé rend ses mouvements au budget, sans recalculer `ending_balance` (`update-asset.use-case.ts` vide seulement le cache, `remove-asset.use-case.ts:22`). Les mois passés gardent leur résultat et le report ne colle plus au détail du mois. Evidence choix 4 de `planner-notes.md`, PUL-390 notes techniques → la story 2 reste-t-elle garantie sur cette branche avant tout déploiement, ou faut-il le 400 de secours du choix 4 dès maintenant?
- « Versée sur / Tiré de » restent calculés par chaque app jusqu'à la story 4 (choix 5) : une Épargne dont le « Compte » est séparé propose encore Livret en face, et l'API l'accepte. C'est le cas que l'epic écarte (l'argent quitte le budget sans que le disponible le voie), et une app installée pourra le faire jusqu'à la mise à jour forcée, puisque la vérification de la story 4 ne porte que sur un choix qu'on change. Evidence PUL-388 « Le compte d'en face quand le Compte est séparé », PUL-392 notes techniques → ajouter cette limite des apps installées au ticket, ou refuser à l'API tout nouveau couple séparé + compte du budget dès la story 4?
- Une app installée qui supprime un objectif compte une Épargne séparée liée dans le disponible libéré, car elle ignore le champ `separated` de l'impact de suppression. Evidence `shared/schemas.ts` (`savingsGoalDeletionBudgetLineSchema.separated`), choix 19 → l'ajouter aux limites acceptées de CA32?

### Suggestions

- Le libellé change selon la plateforme hors du français : en anglais « Set apart from the budget » (web `public/i18n/en.json:809,1674`), « Separate from budget » (Android `en.json:1397-1398`), « Separate from the budget » (iOS) ; en allemand « Vom Budget getrennt » (web, iOS) contre « Getrennt vom Budget » (Android `de.json:321,1397`) → un seul terme par langue, comme l'epic le veut en français.
- Pour les stories 4 et 5, sans réécriture : `accountEffects` range les comptes dans l'ordre de la liste des comptes, pas « dans le sens de l'argent » (PUL-392 CA11) ; `AccountEffect` n'a pas de ligne « déjà compris dans ta saisie du … » (PUL-393 CA10) ; `AccountListRequest.account` n'a ni nature ni compte d'en face (PUL-392 CA3) → les ajouter dans la story qui en a besoin, TS et jumeau Swift ensemble.
- `search_movements` de l'assistant ne dit pas qu'un mouvement est séparé (choix 16) : un agent qui additionne ses résultats le compte, alors que CA20 veut qu'il les cite à part → ajouter le compte et « Séparé du budget » à chaque ligne.

### Holds

- Totaux serveur : chaque lecture qui additionne passe par `#keepBudgetSide` ou `separatedSections` (recalcul, agrégats, historique de la projection, détail, export, historique d'étiquette, rapport de l'assistant). `ending_balance` ne s'écrit que par `recalculate` (la RPC de pointage n'y touche pas, aucune fonction SQL ne le calcule), et chaque écriture appelle ce recalcul filtré : prévision et imprévu, report, lissage, import, propagation du modèle, objectifs, outils d'écriture de l'assistant.
- Apps installées (CA32) : seuls `/details`, `/export` et `/budget-templates/:id/lines` portent des listes qu'elles additionnent ; `/transactions/budget/:id` n'a aucun appelant au tag v0.67.0 ; le contexte de comparaison est fixe ; leurs schémas de réponse Zod ne sont pas stricts et Codable ignore les champs nouveaux ; les champs de requête nouveaux sont facultatifs ; la RPC garde ses 6 arguments par défaut.
- Côté d'un réel rattaché : il suit sa prévision, que la contrainte de même budget (`20260723120000`) met toujours dans la carte, et `list_asset_movements` fait bouger le compte de la prévision : côté et valeur concordent, jumeau Swift aligné (`AccountSides.swift:140-147`).
- Calculateur d'effet, sondé avec `bun` sur la source : « Menuisier » passé sur Compte courant annonce −5 000, Compte courant 5 000 → 0, Chantier Dupont 15 000 → 20 000 (CA27) ; sa suppression, Chantier Dupont 15 000 → 20 000. Dépointer un mouvement séparé ne serait pas décrit, mais aucun formulaire de modification ne change le pointage (iOS `MovementSheet+Details.swift:37`, Android `transaction-sheet.tsx:750`, web garde `checkedAt`).
- Compte par défaut : seule l'API écrit `user_default_account`, le trigger le vide à la séparation, et les trois apps relisent le réglage après avoir séparé le compte.
- Flag éteint : les formulaires web envoient `accountId: undefined`, donc modifier un mouvement séparé ne le ramène pas dans le budget.
- Textes français : « Séparé du budget », « Séparés du budget », « Disponible à dépenser », la phrase de CA1 mot pour mot ; ni « Hors budget » ni « valise » dans un texte de l'app ; tutoiement partout.
- « Choix faits seul » : aucun ne contredit l'epic ; 4 et 5 renvoient à des stories du même lot, 11 est une limite rare épinglée par un test.

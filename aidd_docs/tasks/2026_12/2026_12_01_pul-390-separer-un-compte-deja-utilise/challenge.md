# Challenge: PUL-390 « Séparer un compte déjà utilisé dans le budget », branche `feat/pul-388-comptes-separes` à `96a6a3c0b` (`bb5922a28..HEAD`)

## Round 1

Aim: changer le côté d'un compte qui a des mouvements, ou supprimer un compte séparé, met tout son passé du même côté, annonce les vrais chiffres avant d'écrire, et laisse justes chaque « Disponible à dépenser » et chaque report, apps installées comprises.

### Deal breakers

- None

### To decide

- Un échec du recalcul après l'écriture laisse des mois faux pour toujours, et la règle de l'epic « les apps n'affichent jamais un total qui compte un mouvement séparé » tombe. Maya sépare Chantier Dupont : le `PATCH` écrit le compte, puis un des recalculs lancés en parallèle, un par mois touché (`update-asset.use-case.ts:51`), échoue sur une erreur passagère de Supabase : 500 critique (choix 11). Octobre garde 6 000, novembre affiche 12 000 au lieu de 6 000. Réessayer ne répare rien : l'app relit un compte déjà séparé, le calcul à blanc rend 0 (`get-asset-budget-impact.use-case.ts:64`) et un `PATCH` du même réglage ne recalcule rien (`update-asset.use-case.ts:99`) ; après une suppression, le compte n'existe plus (`remove-asset.use-case.ts:32`). Seule une écriture dans octobre le corrige, aucun chemin ne recalcule tous les mois, et le risque grandit avec l'historique : séparer le compte par défaut (CA5) lance un recalcul par mois. Story PUL-390 → garder le choix 11 comme `remove-savings-goal`, ou calculer d'abord le résultat de chaque mois avec le côté changé (`calculateEndingBalance(budgetId, sideAccounts)`, déjà utilisé par le calcul à blanc) et n'écrire le compte et les résultats qu'ensuite, pour qu'un échec de lecture ou de déchiffrement n'écrive rien ?

### Suggestions

- Le calcul à blanc bloque le changement de côté et la suppression d'un compte séparé pour qui a une ligne indéchiffrable (budget créé depuis un modèle public avant `20260508120000`, `docs/adr/0010-deferred-decisions.md`). `previewAvailable` déchiffre en mode strict sans rattraper l'erreur (`recalculate-budget-balances.use-case.ts:98`), alors que `recalculate` saute exprès ce mois (`:39`, commit `44e18b69a`, « bricked every write »). Une telle ligne dans un mois touché, ou dans le mois en cours, et le web affiche `impactError` sans enregistrer (`asset-form-dialog.ts:426`), Android grise « Supprimer » (`delete-asset-dialog.tsx:63`), iOS montre un toast : il ne reste qu'archiver. Story PUL-390 → sur `ENCRYPTION_DECRYPT_FAILED`, garder le `ending_balance` stocké comme `recalculate`, ou rendre `available: null` (l'annonce donne alors le nombre seul).
- Android, supprimer un compte séparé sans mouvement : tant que le calcul à blanc tourne, `announces` vaut vrai (`delete-asset-dialog.tsx:35-38`), donc la feuille d'annonce s'ouvre en chargement puis cède la place à l'ancienne boîte. CA10 (« se supprime comme aujourd'hui ») n'est tenu qu'à l'arrivée, et les specs ne testent que des états finis (`isPending: false`). Story PUL-390 → n'ouvrir la feuille qu'une fois `movementCount > 0` connu, comme le web et iOS qui attendent la réponse avant d'ouvrir.
- Stories suivantes : rien à refaire, deux points à porter. PUL-391 CA11 donne le compte par défaut à chaque ligne de modèle et prévision non pointée : séparer ce compte (CA5) touchera chaque mois, soit deux recalculs de tout l'historique en parallèle (calcul à blanc, puis `PATCH`) et l'exposition maximale du point « To decide » → mesurer ce cas sur trois ans d'historique avant de livrer le lot. PUL-392 CA14 : Léa remet Compte commun dans le budget, ses Dépenses « Versée sur » restent et le loyer revient, donc compté deux fois ; l'annonce montre le saut sans dire pourquoi, et `assetBudgetImpactSchema` n'a pas de champ pour le dire → si PUL-392 veut le nommer, un champ facultatif suffit, lu sans casse par les apps installées. PUL-393 (virements gardés tels quels, règle de sa ligne 55) et PUL-394 (guide au passage sur non, annonce à l'enregistrement, l'un après l'autre) ne heurtent rien.

### Holds

- Calcul à blanc puis écriture (choix 12) : le `PATCH` relit les mois du compte au moment d'écrire (`update-asset.use-case.ts:109`) et chaque recalcul relit lignes et côtés en base ; un mouvement ajouté entre-temps depuis un autre appareil fausse au plus le chiffre annoncé, jamais le total enregistré.
- Budget supprimé entre la lecture et le recalcul : `persistEndingBalance` met à jour zéro ligne sans erreur, et les mouvements partent avec le budget.
- Portée du recalcul : le report additionne les résultats stockés des mois précédents (`budget-formulas.ts:488-493`), donc recalculer les seuls mois qui ont un mouvement du compte suffit, mois futurs compris.
- Comptes archivés : 400 côté serveur sauf désarchivage dans le même `PATCH`, formulaire caché dans les trois apps ; supprimer un compte séparé archivé est annoncé, sans « Archiver plutôt ». Aucun autre chemin ne supprime un compte : supprimer un Type qui en contient est refusé (`ASSET_CATEGORY_NOT_EMPTY`), et seul `PATCH /assets/:id` écrit `separated_from_budget`.
- Multi-devises : changer de côté ne réécrit aucun montant ; le recalcul lit les mêmes `amount` du budget, et les règles de valeur ne lisent pas le côté (CA3, spec d'intégration).
- Apps installées : elles n'envoient jamais `separatedFromBudget`, donc ne changent pas de côté ; si l'une supprime un compte séparé, le serveur recalcule quand même, sans annonce jusqu'à la mise à jour forcée ; le report qu'elles lisent sort des résultats recalculés.
- iOS : le défaut de la story 1 est corrigé (`MonthMovements.knowing` oublie un compte remis, `MonthMovements.swift:71`), et `assetStore.onBudgetDataMutation` reprend le rappel des objectifs une fois posé (`PulpeApp+StoreWiring.swift`).
- Compte par défaut : le trigger le vide à la séparation et le remettre sur oui ne le rend pas, exactement comme l'archivage (PUL-389, notes techniques), et l'annonce de CA5 le dit avant.
- « Choix faits seul » contre les « Règles communes » : 2 et 6 ne calculent aucun effet dans une app (chiffres du serveur), 9 applique « on refuse à l'écriture », 12 et 13 tiennent ; seul 11 heurte une règle commune (To decide).

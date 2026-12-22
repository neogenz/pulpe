# Décisions et réexamens : chiffrer les noms

Journal vivant du chantier « chiffrer les noms comme les montants » (epic PUL-382, en pause). Le plan (`plan.md`, `phase-1.md` à `phase-8.md`) a été réécrit le 2026-12-22 sur la clé de noms par compte, à partir de `main` au commit `d8707afdf`. Ce journal dit ce qui a été décidé et pourquoi, le plan dit quoi faire.

## État

- 2026-11-13 : chantier mis en pause. Plan écrit, trois tickets créés : PUL-381 (bug de la clé périmée), PUL-382 (epic), PUL-383 (filet de tests).
- 2026-12-22 : réexamen après fusion de `main` (`d8707afdf`). Rien n'est codé. Une variante nouvelle est proposée.
- 2026-12-22 : Maxime valide la réécriture du plan sur cette variante. Plan réécrit en huit phases, toujours en pause (voir « Décision du 2026-12-22 »).

## Décisions validées en novembre

| #   | Décision                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Les noms sont protégés par la même clé que les montants, celle qui dépend du code PIN. La clé serveur seule, proposée deux fois, a été écartée : Maxime veut la même garantie que pour les montants. |
| Q2  | 13 colonnes dans 9 tables (liste en tête de `plan.md`).                                                                                                                                               |
| Q3  | Le nom chiffré reste dans sa colonne, précédé d'un marqueur versionné. Lecture stricte.                                                                                                               |
| Q5  | Recherche en mémoire côté serveur, 25 résultats. Cache seulement si le p95 de production dépasse 500 ms.                                                                                              |
| Q6  | Un compte qui ne revient pas reste en clair. Aucun texte ne dit « tous » ni « 100 % ». Maxime : « pas grave, osef de ceux qui ne reviennent pas ».                                                    |
| Q7  | Un compte est converti en arrière-plan à sa première requête dont la clé est validée. Tout ou rien.                                                                                                   |
| Q8  | Clé périmée : écran du code PIN. Un nom isolé illisible : texte neutre à la place.                                                                                                                    |
| Q9  | Code PIN et clé de récupération perdus : les noms sont perdus, comme les montants.                                                                                                                    |
| Q10 | Les index d'unicité sur les noms disparaissent, le serveur vérifie les doublons.                                                                                                                      |
| Q11 | Interrupteur : le compte de Maxime pendant une semaine, puis tout le monde, après un export chiffré des 9 tables.                                                                                     |
| Q12 | Sortie silencieuse, puis une note « Quoi de neuf ». « montants » devient « montants et noms ».                                                                                                        |
| Q13 | Contrôles bloquants en CI, chacun prouvé capable d'échouer.                                                                                                                                           |
| Q14 | Go / no-go écrit avant l'activation générale.                                                                                                                                                         |
| Q15 | Ordre des PR : celui des phases.                                                                                                                                                                      |
| Q16 | Trace dans Linear, ADR avec la PR qui fixe le format.                                                                                                                                                 |

## Réexamen du 2026-12-22

### Toujours pertinent ?

Même réponse qu'en novembre : utile, pas urgent. Aucun fait nouveau ne le rend plus pressant.

- Les 13 colonnes existent toujours. Aucune colonne de texte libre n'a été ajoutée : les trois nouvelles tables (`user_reconciliation`, `user_default_account`, `asset_transfer`) ne portent que des montants, des dates et des identifiants.
- `transaction.name` reçoit le nom de la contrepartie quand un relevé bancaire est importé (`camt053.parser.ts:157-164`) : des noms de personnes et d'entreprises. C'était déjà vrai et pesé en novembre. L'import est derrière le flag `transaction_import`.
- Les textes publics ne promettent rien sur les noms. Page de confidentialité : « Les montants financiers sont chiffrés en base avec AES-256-GCM. » Dans l'app : « Ce code protège tes montants. »
- La seule exposition réelle constatée depuis novembre ne venait pas de la base : des données privées apparaissaient dans les enregistrements de session PostHog. Corrigé par la PR #1026, fusionnée dans `main` le 2026-12-22, pas encore en production (dernier tag : `v0.67.0`).
- Aucun déclencheur listé le 2026-11-13 n'est arrivé à ma connaissance : positionnement « vie privée » sur la landing, croissance, tiers qui accède à la base. Non vérifié : une demande d'utilisateur.

### Ce que `main` a rendu faux dans le plan

- Changement de code PIN : la fonction SQL qui rechiffre les données d'un compte a 5 points d'entrée, plus 3. Le backend appelle `rekey_user_encrypted_data_with_asset_transfers`. Le plan parle de « v1 à v3 » et d'un « v4 » : celui des noms serait le sixième (`phase-5.md`, une ligne de `plan.md`).
- Quatre fonctions SQL citées par le plan ont été redéfinies depuis : `create_budget_from_template`, `create_template_with_lines` (`phase-4.md`), `create_savings_goal_withdrawal`, `update_savings_goal_withdrawal` (`phase-3.md`, `phase-6.md`). À relire avant d'exécuter ces phases.
- Inchangé : les 5 recherches par nom (`imatch`) et les 3 tris par nom du backend, aucune migration ajoutée ne trie, ne compare ni ne compose un nom en SQL (deux fonctions ajoutées renvoient ou copient un nom tel quel, voir « Décision du 2026-12-22 »), PUL-381 n'est pas corrigé, l'ADR 0020 est libre, le backend n'a toujours pas d'outil d'alerte, le validateur de plan répond `VALID`.

### Défaut trouvé dans le plan actuel

La conversion d'un compte en arrière-plan (`phase-6.md`, tâche 4.3) garderait la clé du compte prise dans le cache. Ce cache rend son propre tampon mémoire (`aes-gcm.crypto-service.ts:263`, `:274`, `:300`) et le remet à zéro quand le code PIN change (`:935`, `:1393-1401`) ou quand l'entrée du cache est évincée (`:1404-1408`). Une conversion encore en cours à ce moment chiffrerait les noms avec une clé faite de zéros, et la relecture de contrôle prévue passerait quand même : elle utiliserait la même clé à zéro. Correction, quelle que soit la variante : tout travail d'arrière-plan copie la clé avant de s'en servir.

### Une meilleure solution ?

Pistes vérifiées puis écartées :

- **Chiffrement dans Postgres** (pgsodium, colonnes chiffrées de façon transparente). La documentation Supabase du jour dit que pgsodium va être déprécié et qu'elle ne le recommande pas (https://supabase.com/docs/guides/database/extensions/pgsodium). Les ADR 0012 et 0013 l'excluaient déjà.
- **Chiffrement dans les apps**. Trois apps à modifier, et le serveur ne pourrait plus chercher, vérifier les doublons ni composer de texte.
- **Moins de colonnes**. La colonne la plus sensible, `transaction.name`, est aussi la plus chère : c'est elle que la recherche lit.

Trois variantes restent. Les deux premières datent de novembre, la troisième est nouvelle.

| Variante                                    | Qui lit les noms                                                                  | Comptes qui ne reviennent pas | Changer de code PIN                        |
| ------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------ |
| **Plan actuel** : même clé que les montants | Il faut le code PIN et la clé serveur                                             | En clair pour toujours        | Rechiffre chaque nom du compte             |
| **Clé serveur seule** (écartée, Q1)         | La clé serveur suffit                                                             | Chiffrés                      | Rien à faire                               |
| **Clé de noms par compte** (nouvelle)       | Comme le plan actuel dès que le compte est revenu. Avant : la clé serveur suffit | Chiffrés                      | Reprotège une seule valeur, la clé de noms |

#### La clé de noms par compte

Chaque compte reçoit une clé tirée au hasard, qui ne change jamais : sa clé de noms. Tous ses noms sont chiffrés avec elle. Ce qu'on protège ensuite, c'est cette clé, une seule valeur rangée dans `user_encryption_key`. Deux étapes, livrées séparément :

1. **La clé de noms est protégée par la clé du serveur.** Une passe lancée à la main chiffre les noms de tous les comptes, absents compris. Tant qu'on en reste là, un script peut tout remettre en clair. À ce stade la protection vaut celle de la variante « clé serveur seule ».
2. **Elle est reprotégée par la clé qui dépend du code PIN**, à la première requête validée du compte. Une ligne modifiée, et la copie protégée par le serveur est effacée. À partir de là, les noms de ce compte ont la même garantie que ses montants. Cette étape a son propre interrupteur, activé après une période d'observation : une fois un compte reprotégé, le retour arrière par script n'existe plus pour lui.

Exemple avec un compte de 3 ans et 2 000 noms (ordre de grandeur, non mesuré) :

- Changer de code PIN. Plan actuel : les 2 000 noms sont relus, rechiffrés, envoyés et vérifiés dans une seule transaction. Clé de noms : une valeur est reprotégée, les 2 000 noms ne bougent pas.
- Une personne inscrite en mars et jamais revenue. Plan actuel : ses noms restent lisibles dans la base pour toujours. Clé de noms : ils sont chiffrés dès la passe.

Effet sur le plan, phase par phase :

- Phases 1 à 4 : inchangées. La phase 4 charge en plus la clé de noms.
- Phase 5 (changement de code PIN, récupération) : c'est elle qui fond le plus. Plus de noms dans la fonction SQL, plus de comptage par table, plus d'ordre d'écriture pour les noms d'objectifs, plus de cas à 1 000 lignes. La fenêtre où un nom écrit pendant un changement de code PIN devient illisible disparaît pour les noms (elle reste pour les montants, comme aujourd'hui). Il reste un sixième point d'entrée qui transporte une valeur de plus, le refus de l'ancien point d'entrée et les tests de déploiement progressif.
- Phase 6 : l'interrupteur, les contraintes relâchées, les écritures chiffrées, les contrôles de CI et la conversion ligne par ligne restent. La conversion ne tourne plus dans les requêtes des utilisateurs pour toujours : elle est lancée une fois, à la main. L'alerte « compte à moitié converti » reste pendant la passe.
- Ajouts : deux colonnes pour la clé de noms, sa création sans doublon, les scripts aller et retour, la reprotection et son interrupteur, le compteur des comptes pas encore reprotégés.

Le gain est d'abord en risque et en couverture, pas en volume : le volume total n'a pas été chiffré.

Limites à accepter :

- Tant qu'un compte n'est pas revenu, ses noms sont au niveau « clé serveur seule ». Dans le plan actuel ils seraient en clair.
- La clé de noms ne change pas quand le code PIN change. Quelqu'un qui l'aurait obtenue avant pourrait lire les noms écrits après. Il lui faut déjà la clé serveur, et avec elle un code PIN à 4 chiffres se devine en essayant les 10 000 codes. Le temps par essai n'est pas mesuré : le « 1,1 s » noté ici le 2026-12-22 venait d'une machine saturée et ne vaut rien.
- Une sauvegarde prise avant la reprotection contient la clé de noms protégée par le serveur seul. Même raisonnement. Attendre l'expiration de ces sauvegardes avant d'écrire « protégés par ton code ».
- Les textes ne peuvent pas dire « protégés par ton code » pour tous les comptes. Ils peuvent dire, et c'est vérifiable, que tous les noms sont chiffrés en base.

#### Relecture indépendante de la variante (2026-12-22)

Un relecteur sans connaissance de ma préférence a comparé les trois variantes dans le code. Verdict : la clé de noms par compte, en deux étapes, à condition de corriger les points 1 et 2. Points recoupés dans le code, sauf mention contraire :

1. **Critique.** Le piège du tampon de clé remis à zéro, décrit plus haut, toucherait aussi la reprotection : la clé de noms serait enfermée sous une clé faite de zéros et la copie du serveur effacée. Correction : copier la clé du compte, la valider et protéger la clé de noms dans le même bloc, relire le résultat avant d'écrire.
2. **Critique.** L'ancien point d'entrée du changement de code PIN vérifie avant de verrouiller la ligne de clé (`20261202140000_asset_transfers.sql:322-332`, verrou dans `20260804130000_lock_down_user_encryption_key.sql:45-47`). Une reprotection validée entre les deux laisserait la clé de noms sous l'ancien code PIN. Correction : verrouiller la ligne de clé avant la vérification, et le nouveau point d'entrée écrit toujours la clé de noms reprotégée.
3. **Élevé.** Deux premières utilisations simultanées peuvent créer deux clés de noms, et les noms du perdant deviennent illisibles. Correction : écrire seulement si la case est vide, puis relire la gagnante, comme le fait déjà le sel (rapporté par le relecteur, `aes-gcm.crypto-service.ts:1450-1459`, pas relu par moi).
4. **Élevé.** La création du coffre refuse un compte sans `key_check` qui possède déjà des données chiffrées (`aes-gcm.crypto-service.ts:467-476`). Si les noms chiffrés par la passe comptent comme telles, ce compte ne peut plus créer son coffre. Correction : ne pas les compter.
5. **Moyen.** Les points 5 et 6 du relecteur sont déjà dans le texte : interrupteur dédié pour la reprotection, clé de noms qui ne tourne pas.

Non vérifié par le relecteur ni par moi : les données de production, la durée de conservation des sauvegardes, les courses SQL sur une vraie base, les apps.

### Recommandation

1. Le chantier reste en pause. Rien de nouveau ne justifie de le sortir avant le travail sur la rétention.
2. S'il sort un jour : la clé de noms par compte plutôt que le plan actuel. Elle respecte Q1 pour tout compte qui revient, elle couvre les comptes absents que Q6 abandonnait, et son étape 1 est utile seule et réversible.
3. PUL-381 se corrige seul, quand Maxime veut : c'est un bug visible aujourd'hui, avec ou sans ce chantier.

### Décision du 2026-12-22 : réécrire le plan sur la clé de noms

Maxime : « Oui, et donc ce serait envisageable sans créer trop de friction et perdre des features ? »

Décision : le plan est réécrit sur la clé de noms par compte. Le chantier reste en pause.

Réponse à sa question, vérifiée dans le code et en production (lecture seule, nombres uniquement) :

- Pour l'utilisateur, aucune app n'est à mettre à jour : tout se passe dans le serveur, seule la phase 1 (PUL-381) touche l'app web. Deux effets visibles, le jour de la passe seulement : sur le web, la « Dernière modification » de chaque budget prend la date de la passe (un changement de code PIN le fait déjà) ; une opération sur un objectif préparée avant la passe et confirmée après est refusée une fois, il suffit de recommencer.
- Aucune fonctionnalité n'est retirée. La recherche, les tris, le refus des doublons, les noms générés, les copies de noms d'objectif, l'import bancaire, l'assistant et l'export continuent, parce que le serveur déchiffre un nom avant de s'en servir.
- La recherche reste légère à la taille actuelle : le plus gros compte a 807 mouvements et 1 216 prévisions, soit environ 2 000 noms à déchiffrer, 14 ms au mieux sur une machine pourtant saturée. Le temps de réponse réel reste à mesurer (phase 3).
- Ce qui se perd, déjà accepté en novembre :
  - deux créations simultanées du même nom de tag peuvent passer toutes les deux (Q10) ;
  - lire un nom en base, pour le support ou pour comprendre l'usage : après l'étape 1 il faut un script et la clé serveur, après l'étape 2 c'est impossible pour un compte reprotégé ;
  - un compte qui perd son code PIN et sa clé de récupération garde ses noms aujourd'hui, puisque seuls les montants dépendent du code. Après l'étape 2 il les perd aussi (Q9).
- Friction pour Maxime : deux interrupteurs, une commande à lancer une fois, un compteur quotidien à lire, et une règle durable : le SQL ne trie, ne compare et ne compose plus jamais un nom.

Chiffres de production lus le 2026-12-22 : 201 comptes, tous avec un coffre ; 19 912 lignes dans les neuf tables de noms, dont 13 637 prévisions et 2 931 mouvements ; plus gros compte 1 216 prévisions et 807 mouvements ; PostgreSQL 17.6 avec ICU `en-US`, comme en local ; sauvegardes quotidiennes gardées environ une semaine, sans restauration à un instant précis.

Ce que la réécriture change :

- Huit phases au lieu de sept, dans l'ordre d'exécution. 1 à 3 gardées. 4 : clé de noms et lecture des deux formats. 5 : écritures chiffrées et passe sur tous les comptes. 6 : étape 1 en production. 7 : la clé de noms suit le code PIN. 8 : étape 2 en production et textes publics.
- Le plan peut s'arrêter après la phase 6 : tous les noms sont chiffrés, et un script peut encore tout annuler.
- Q6 et Q7 sont remplacées : plus de conversion dans les requêtes des utilisateurs, plus de comptes absents laissés en clair. Q15 devient « le changement de code PIN transporte la clé de noms avant la première reprotection ».
- Les six points du relecteur sont traités : tampon remis à zéro (phase 4, tâche 2 et phase 7, tâche 4), verrou avant contrôle (phase 7, tâche 2), deux clés créées en même temps (phase 4, tâche 2), coffre refusé à tort (phase 5, cas de test), interrupteur propre à la reprotection (phase 7, tâche 4), clé qui ne tourne pas (limite écrite dans l'ADR, phase 4).
- Trouvé pendant la réécriture : un objectif enregistré sans changer son nom serait rechiffré, paraîtrait renommé au déclencheur SQL qui compare l'ancien et le nouveau nom stocké, et réécrirait toutes ses copies. Le dépôt garde la valeur stockée quand le nom n'a pas changé (phase 5, tâche 3).
- Chemins de noms absents du plan de novembre, ajoutés : la lecture des comptes hors de leur dépôt (`side-accounts.ts`, six appelants), `list_asset_movements_for`, `create_asset_with_first_snapshot`, les fonctions d'écriture avec tags.

### Relecture indépendante du plan réécrit (2026-12-22)

Un relecteur qui n'a pas écrit le plan l'a confronté au code. Exigences couvertes, prérequis couverts, deux manques. Chaque point a été vérifié dans le code avant d'être corrigé dans le plan.

- Lecture incomplète en phase 7 : la saisie du code PIN remplit le cache, donc la requête suivante ne relit pas la ligne de clé et n'aurait rien reprotégé ; les requêtes lisent la ligne de clé par un second lecteur, qui doit lui aussi rendre les deux colonnes ; la démo web envoie sa clé publique sur ses requêtes ordinaires. Corrigé : phase 7, tâches 3 et 4.
- Affirmation fausse : « le compteur de version d'un objectif bouge une fois par compte ». Il bouge une fois par ligne liée. Corrigé : `plan.md`, phase 5.
- Trouvés en cherchant à casser le montage :
  - la passe et un changement de code PIN pouvaient se bloquer l'un l'autre : la passe prend maintenant le même verrou en premier ;
  - une passe retour pouvait écrire en clair un compte reprotégé entre-temps : la fonction SQL le refuse sous son verrou ;
  - un tampon de clé pouvait être remis à zéro pendant une lecture : la clé de noms est sortie au moment où la clé est validée ;
  - le script de la passe aurait démarré les tâches planifiées du serveur dans un second processus : il ne charge que le module de chiffrement.
- Aucun enchaînement trouvé qui perde un nom ou le chiffre avec une clé à zéro.

Règle ajoutée : une fois un compte reprotégé, aucune version du serveur antérieure à la phase 7 ne doit tourner.

Non vérifié par le relecteur ni par moi : rien n'a été exécuté (ni SQL, ni tests), la durée de la passe, le temps de réponse de la recherche en production, les builds iOS plus vieux que la gestion de la clé périmée.

Reste à trancher le jour où le chantier sort de pause : la durée d'observation entre les deux étapes (deux semaines par défaut dans le plan), et si les phrases « montants » des apps changent aussi (Q12).

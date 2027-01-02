---
objective: "L'app web de Pulpe est en React avec le design system « Feutre », aux mêmes adresses, avec les mêmes parcours et les mêmes montants, et l'app Angular est retirée du dépôt."
status: pending
---

# Plan: Réécriture de l'app web en React, design system « Feutre »

Source: demande de Maxime du 2 janvier 2027 : réécrire l'app web en React pour utiliser coss ui, beUI et interior, garder le logo, les couleurs et l'identité de Pulpe avec un vrai design system, et prévoir l'effet sur l'hébergement, le déploiement et les releases. Code lu sur `origin/main` `bbe9d1105`, puis ce qu'a ajouté `6f9b56347`. « L'essai » désigne une page « Ce mois-ci » refaite en React le même jour, hors du dépôt.

La nouvelle app grandit dans `web/`, à côté de `frontend/`, et arrive dans `main` phase par phase. Elle s'ouvre sous `/v2/`, à la même adresse que l'app actuelle, donc avec la même session et le même code PIN. La bascule tient en un commit, et Vercel sait remettre la version d'avant sans rien reconstruire.

Deux moments pour s'arrêter : à la fin de la phase 1 si le look ne convainc pas, à la fin de la phase 3 si un critère technique ne tient pas. La phase 2 sert à l'app actuelle dans tous les cas.

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Design system « Feutre » web et écrans validés | [`phase-1.md`](./phase-1.md) | none |
| 2   | Filet de tests commun aux deux apps | [`phase-2.md`](./phase-2.md) | none |
| 3   | Socle React servi sous `/v2/` | [`phase-3.md`](./phase-3.md) | 1, 2 |
| 4   | Entrer dans Pulpe | [`phase-4.md`](./phase-4.md) | 1, 2, 3 |
| 5   | Ce mois-ci et la saisie d'un mouvement | [`phase-5.md`](./phase-5.md) | 1, 2, 3 |
| 6   | Détail d'un budget | [`phase-6.md`](./phase-6.md) | 1, 2, 3, 5 |
| 7   | Budgets et modèles | [`phase-7.md`](./phase-7.md) | 1, 2, 3, 4, 5, 6 |
| 8   | Objectifs d'épargne | [`phase-8.md`](./phase-8.md) | 1, 2, 3, 5, 6 |
| 9   | Patrimoine et comparaison des comptes | [`phase-9.md`](./phase-9.md) | 1, 2, 3, 5, 6 |
| 10  | Réglages, tags, connexions, visite guidée, nouveautés | [`phase-10.md`](./phase-10.md) | 1, 2, 3, 4, 5, 6, 7, 8, 9 |
| 11  | Bascule | [`phase-11.md`](./phase-11.md) | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 |
| 12  | Retrait d'Angular | [`phase-12.md`](./phase-12.md) | 11 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://vercel.com/docs/project-configuration/vercel-json | Vercel sert d'abord un fichier qui existe, puis applique les réécritures : `/v2/assets/…` est servi tel quel, et une page comme `/v2/budget` demande sa propre règle |
| https://openapi.vercel.sh/vercel.json | Chaque commande de `vercel.json` est limitée à 256 caractères |
| https://vercel.com/docs/instant-rollback | Une mise en ligne précédente se remet sans reconstruire : sur Pro, n'importe laquelle déjà servie en production ; sur Hobby, la dernière seulement ; et tant que Vercel la conserve. Après un retour arrière, les nouvelles versions ne sont plus rattachées au domaine tant qu'on n'en promeut pas une (`vercel promote`) |
| https://vite.dev/guide/build | Vite émet `vite:preloadError` quand un fichier d'une ancienne version n'existe plus |
| https://vite.dev/config/shared-options | `publicDir` accepte un dossier situé hors du paquet, et `false` le coupe |
| https://turborepo.com/docs/reference/configuration | `$TURBO_ROOT$` ajoute à la clé de cache des fichiers situés hors du paquet |
| https://turborepo.dev/docs/reference/run | `--affected` choisit les paquets dont un fichier a changé, pas ceux qui lisent ce fichier depuis un autre paquet |
| https://github.com/PostHog/posthog/blob/master/cli/src/utils/files/selection.rs | L'envoi des source maps parcourt les sous-dossiers : `v2/assets/` est couvert sans réglage |
| https://claude.ai/artifact/A5hbo1EBn92Jb5XaDFjfjf | Le design system « Feutre » pour le web, déjà construit : tokens, composants et pages types |
| https://github.com/cosscom/ui | coss ui : composants copiés dans le dépôt, bâtis sur Base UI et Tailwind 4, licence MIT |
| https://beui.dev/r/registry.json | beUI fournit courbe, barres, mini-courbe, Sankey, anneau et chiffre animé ; licence MIT |
| https://pro.beui.dev/terms | La version payante interdit de publier son code dans un dépôt public, et Pulpe est public |
| https://github.com/ddoemonn/interior | interior : licence MIT, un seul auteur, créé le 30 juillet 2026 : à limiter à quelques détails |

## Impact

| Category                                           | Verdict and evidence | Handled in         |
| -------------------------------------------------- | -------------------- | ------------------ |
| runtime | Un fichier absent répond 200 avec une page HTML (constaté sur la production). Il faut une règle `/v2/` avant la règle générale de `vercel.json`, et une page ouverte pendant une mise en ligne doit se recharger | 3 |
| runtime | Un onglet ne se recharge qu'une fois après un fichier disparu, puis plus jamais : `navigation-error-handler.ts` n'efface pas sa garde, que les deux apps partagent. Un onglet rechargé à la bascule resterait bloqué après un retour arrière | 2, 3, 11 |
| runtime | `ignoreCommand` (`vercel.json`) saute la construction quand aucun dossier listé n'a changé : sans `web`, un commit React ne serait jamais mis en ligne, et rien ne le dirait. Elle fait 241 caractères pour 256 permis : ` web` passe, presque rien de plus | 3 |
| runtime | Session, clé du PIN et réglages sont rangés dans le navigateur, par adresse : rien à retaper sous `/v2/`. Une clé non mémorisée reste propre à son onglet, comme aujourd'hui | 3 |
| runtime | CSP : l'essai ne déclenche aucune violation sous la règle exacte de production. Le serveur de développement de Vite ajoute un script en ligne que cette règle bloque, donc les tests navigateur tournent sur l'app construite | 3 |
| runtime | Poids du premier chargement : 342 kB gzip aujourd'hui (28 fichiers JavaScript, mesuré en production), 178 kB pour le socle React de l'essai, puis 116 kB de PostHog. Non vérifié sur l'app réelle | 3 |
| runtime | `posthog-sanitizer.ts` n'accepte que les noms `main`, `chunk`, `runtime` et `polyfills` : les fichiers de Vite (`/assets/…`) seraient effacés des erreurs, devenues illisibles | 3 |
| runtime | Les enregistrements de session tournent en production sur 10 % des visites (`/config.json`), alors que `docs/MONITORING.md` les dit coupés. Les masques de montants doivent exister avant toute mise en production | 3, 11 |
| runtime | Retour de Google et d'Apple : la production accepte `https://app.pulpe.app/**` (`docs/DEPLOYMENT.md`), donc `/v2/`. La liste du staging n'est pas dans le dépôt : non vérifiée | 4 |
| runtime | Après un retour arrière, la release suivante serait déclarée faite alors que l'ancienne version répond : `production-finalize.yml` ne regarde que le statut Vercel et un code 200. Le forfait Vercel fixe jusqu'où on peut revenir : à relire avant la bascule | 11 |
| runtime | Défaut existant, à traiter dans son propre ticket : le staging renvoie vers la page de connexion de Vercel, et `staging-proof.yml` suit cette redirection. Son code 200 ne prouve donc rien sur l'app | Hors plan |
| runtime | Si `MIN_WEB_VERSION` est relevé puis l'app ramenée en arrière, la version servie passe sous le minimum et tout le monde reste bloqué sur « mise à jour obligatoire » : `app-version-payload.ts` ne borne que le minimum iOS | 11 |
| regression | 42 des 43 fichiers de la suite navigateur ouvrent leur session par un raccourci qui n'existe qu'en développement (`isE2EMode()`). Sur une app construite, donc sur React, ils resteraient devant la page de connexion | 2 |
| regression | 21 fichiers de la suite navigateur (43 fichiers, 192 tests) s'accrochent au code Angular. Aucun test navigateur sur le consentement MCP, la création et l'export de budgets, l'import de relevé, les pages légales, la maintenance, les montants masqués et la mise à jour forcée | 2 |
| regression | 73 942 lignes de tests unitaires Angular ne se reprennent pas telles quelles | 4, 5, 6, 7, 8, 9, 10 |
| regression | `ph-no-capture` est posé 351 fois à la main. Quatre contrôles ne lisent que l'app Angular : `replay-privacy-policy.spec.ts`, `amount-precision-policy.spec.ts`, `posthog-sdk-contract.spec.ts` et `check-no-inline-scripts.ts`. Un oubli côté React passerait inaperçu | 3 |
| regression | La logique Android diffère du web sur trois points vus dans le code : l'ordre de « À pointer », la phrase d'état de l'accueil, la règle du mot de passe | 4, 5 |
| regression | D'autres s'appuient sur les adresses du web : mails Supabase et apps (`/reset-password`), assistants (`/mcp-consent`), site vitrine (`/signup`, `?lang=`), stores (`/legal/…`), anciens liens `/app/…` | 4, 11 |
| architecture | Un paquet de plus : huit champs de version au lieu de sept, des listes de paquets écrites en dur dans les contrôles, et un dossier inconnu du pipeline lance tout, iOS compris. Turborepo saute sans rien dire un contrôle qu'un paquet ne déclare pas | 3 |
| architecture | Pendant la coexistence, catalogues, `config.json`, scripts de démarrage et nouveautés restent dans `frontend/`, lus par les deux apps : une seule source, déplacée à la fin. Quand seul un catalogue change, Turborepo ne relance pas les tests de `web` : c'est le contrôle de types, lancé sur tous les paquets, qui voit une clé disparue | 3, 12 |
| documentation | `DESIGN.md` impose au web Manrope, des chiffres à largeur fixe et un haut d'écran en deux zones : trois règles que « Feutre » change. `docs/DEPLOYMENT.md` exclut tout retour arrière. Plus de 80 fichiers hors de `frontend/` nomment l'app Angular | 3, 11, 12 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| En cas d'écart entre ce plan ou le code existant et une planche validée en phase 1 (page type ou écran dessiné ensuite), la planche gagne ; l'écart est dit dans la PR | Même règle que la refonte iOS |
| Au-delà d'environ 300 lignes nettes, s'arrêter et proposer des alternatives (`AGENTS.md`) | Chaque phase dépasse ce seuil : les alternatives sont dans Décisions, et une phase se livre en plusieurs PR, une par parcours |
| La règle écrite l'emporte sur le code voisin (`AGENTS.md`) | Le code Angular n'est pas un modèle à copier en React |
| Un montant montre ses centimes seulement s'il en a, par `formatAmount` de `pulpe-shared` (`webapp-currency-formatting.md`) | Aucun second formateur dans `web/` |
| Montants et textes saisis portent `ph-no-capture`, jamais sur un bouton (`posthog-privacy.md`) | Un seul composant `Amount` et un seul `UserText` le font pour tous les écrans |
| Rouge : champ refusé, code faux, suppression. Ocre : prévision dépassée ou mois à combler. L'épargne n'est jamais une alerte ; contraste WCAG AA (`DESIGN.md`) | Vaut pour les composants copiés, dont les couleurs d'origine sont remplacées. `DESIGN.md` met encore un mois à découvert en rouge : corrigé en phase 12 |
| `import * as z from 'zod'`, et repeser l'app après une montée de version (`3-zod@4-runtime-imports.md`) | L'autre écriture embarque toutes les langues de Zod |
| Chaque texte existe en quatre langues, français d'abord (`docs/I18N.md`) | Les textes actuels sont repris ; un texte neuf s'ajoute aux quatre catalogues |
| Voir chaque nouveau test échouer une fois (`aidd_docs/memory/testing.md`) | Un test branché sur la mauvaise app passerait sans rien prouver |
| Captures et vidéos sous `evidence/`, jamais suivies par git (`aidd_docs/memory/testing.md`) | Les comparaisons entre les deux apps y vont |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| App React 19 servie en fichiers statiques, construite par Vite ; TanStack Router et Query, Zustand, i18next ; supabase-js et posthog-js gardent leurs versions. Écartés : Next.js et TanStack Start, Expo pour le web, des écrans React dans l'app Angular | Toutes les pages sont privées : un rendu sur serveur n'apporte rien et ses scripts en ligne affaibliraient la CSP. Expo n'affiche pas les bibliothèques qui motivent la réécriture. Mélanger les deux frameworks fait télécharger les deux et montre deux looks |
| La nouvelle app vit dans `web/` et arrive dans `main` à chaque phase. Écartée : une longue branche | Environ 340 commits ont touché `frontend/` en 30 jours : une branche de plusieurs semaines ne se rattraperait pas |
| Même projet Vercel, même adresse, sous `/v2/` : sur le staging dès la phase 3, en production seulement en phase 11. Écartés : un second projet, un sous-domaine | Session, clé du PIN, configuration et adresses autorisées sont communes. Une autre adresse redemanderait connexion et PIN, et obligerait à changer l'API, Supabase et Turnstile |
| La bascule est un seul commit de release ; `MIN_WEB_VERSION` n'est relevé qu'une fois le retour arrière écarté | Le commit se défait en une action. Relever le minimum trop tôt rendrait le retour arrière pire que le défaut |
| Le design system « Feutre » pour le web existe déjà (phase 1). Une valeur s'écrit dans `tokens.json` et nulle part ailleurs ; à partir de la phase 3, le dépôt devient sa seule source et l'artifact en est republié | Deux endroits où changer une couleur finissent par se contredire |
| Un composant, une source : coss ui pour tout ce qui a une structure, beUI pour les graphiques et le chiffre animé, interior pour quelques détails. Versions gratuites seulement | Trois bibliothèques mélangées au hasard donnent trois styles. coss couvre le plus de besoins et se met à jour en recopiant ses fichiers, jamais modifiés |
| Un seul ajout de produit dans la réécriture : noter un mouvement demande « C'était prévu dans ton budget ? », comme sur iOS et Android. Huit défauts connus du web sont corrigés en écrivant leur écran : PUL-427, PUL-430, PUL-428, PUL-159, PUL-87, PUL-172, PUL-420 (côté web) et PUL-429. PUL-421 se règle à part, avant la phase 8. PUL-153 disparaît avec Angular | Les corriger dans Angular puis les reporter ferait le travail deux fois. PUL-421 vient d'une formule commune au web, à Android et à iOS, et sa règle attend une réponse de Maxime. Toute autre idée devient un ticket |
| À confirmer par Maxime : de la phase 5 à la bascule, l'app web actuelle ne reçoit que des corrections ; iOS et Android continuent | En novembre, les commits ont ajouté 11 600 lignes de production et en ont retiré 3 789 : 7 811 de plus, de 68 204 à 76 015. En décembre, environ 28 000 ajoutées et 36 000 retirées : retour à 68 337. La taille revient au même, mais le code change sans arrêt : un écran refait serait en retard avant d'être livré |
| La logique de l'app Android (environ 12 500 lignes, une fois neuf modules propres au téléphone remplacés) est copiée une fois, puis adaptée ; en cas de différence, le web actuel gagne. Écarté : un paquet commun au web et à Android | Elle parle déjà à la même API avec React. Un paquet commun lierait deux apps pendant que l'une change chaque jour |
| Les tests unitaires Angular ne sont pas repris un par un : un calcul part avec les siens, un composant n'en reçoit que si la suite navigateur ne le couvre pas | La plupart vérifient le montage Angular, pas le produit |
| Une seule suite navigateur, lancée sur les deux apps ; côté React, sur l'app construite. Sa session est simulée dans le navigateur, jamais par un raccourci dans le code livré | C'est la preuve que les parcours sont les mêmes. Un raccourci livré serait une porte d'entrée |
| « Comparer avec mes comptes » arrive en phase 9 ; son bouton manque sous `/v2/` jusque-là | C'est un parcours de 3 500 lignes ouvert par deux écrans, et `/v2/` n'est visible que sur le staging |
| Le lien de mot de passe oublié garde l'adresse `/reset-password`, et le client Supabase ses options par défaut | Les apps iOS et Android ouvrent cette adresse, et un lien demandé sur le web s'ouvre souvent sur un téléphone |

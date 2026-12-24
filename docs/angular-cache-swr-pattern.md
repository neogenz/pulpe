# Cache SWR Angular

Le frontend utilise `ngx-ziflux` pour ajouter un cache stale-while-revalidate aux resources
Angular. La version installée et son API publique sont définies dans
`frontend/package.json`; ne maintenir aucune implémentation locale parallèle.

## Responsabilités

```text
Component → Store route-scoped → API singleton → ApiClient → HTTP
                  └────→ MoneyCache
```

- `MoneyCache` garde les mois, les modèles, les objectifs et les comptes : le serveur calcule
  chacun à partir des autres, donc une écriture les périme tous d'un seul appel.
- Une donnée dont rien d'autre ne dépend (tags, réglages, taux de change, connexions) garde son
  propre `DataCache`, dans son API.
- Une clé a une seule fonction de lecture, à côté de son API : deux écrans ne peuvent pas ranger
  deux formes sous la même clé.
- `ApiClient` reste l'unique frontière HTTP et valide les réponses avec Zod.

## Fraîcheur

- Frais : rendre immédiatement, sans requête.
- Périmé : rendre la valeur en cache et rafraîchir en arrière-plan.
- Expiré : évincer puis charger comme une première visite.

`invalidate(prefix)` marque les clés correspondantes comme périmées ; il ne les supprime
pas. `clear()` est réservé au vidage complet. Les clés suivent
`['domain', 'scope', ...identifiers]`.

Afficher un spinner uniquement pour `isInitialLoading()`. Une revalidation SWR conserve les
données visibles, sous la barre de chargement du haut de page.

## Écritures

Une écriture est une méthode `async` qui lève une erreur. Après l'accord du serveur, elle appelle
`cache.written()`, ou `cache.checked()` pour un pointage. L'écran affiche le refus : dans un toast
avec `toasts.attempt()`, dans le formulaire s'il est encore ouvert.

## Exceptions

Une resource Angular nue reste adaptée à une recherche ponctuelle ou à un flux qui ne doit
pas survivre à la navigation. Un store de données métier persistant utilise le cache.

Les règles d'édition détaillées vivent dans
`.claude/rules/03-frameworks-and-libraries/angular-store-pattern.md`; les définitions
TypeScript installées de `ngx-ziflux` tranchent en cas de divergence.

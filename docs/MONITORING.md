# Monitoring et suivi d'erreurs - PostHog

## Modèle de collecte livré

- Les sessions authentifiées utilisent l'UUID Supabase comme `distinct_id`; email et
  prénom restent disponibles dans PostHog pour relier un incident à un compte de support.
- Les montants, libellés financiers, clés de récupération, tokens et contenus saisis sont
  retirés avant envoi. Le sanitizer web est fail-closed et les surfaces sensibles portent
  `ph-no-capture`.
- La landing `https://pulpe.app` garde une identité analytics indépendante. Aucun
  `distinct_id`, identifiant d'appareil ou identifiant de session n'est transféré
  vers `https://app.pulpe.app`; les CTA ne transmettent que leurs paramètres UTM.
- PostHog est actif en production selon les variables d'environnement et reste
  configurable dans les environnements local et preview.
- Le session replay web est forcé à l'arrêt en production. Il reste activable par
  configuration dans les environnements local et preview. Sur iOS, replay et
  télémétrie réseau associée restent désactivés dans tous les environnements.
- Le réglage « Partager les diagnostics », activé par défaut, utilise l'opt-out persistant
  natif de PostHog sur chaque appareil. Sa désactivation arrête les captures, efface
  l'identité locale et n'affecte ni le compte Supabase ni les autres appareils. Il se
  trouve dans `Paramètres → Données de diagnostic` sur le web et
  `Préférences → Données et confidentialité` sur iOS.

Ce document décrit le comportement technique; il ne constitue pas une validation
juridique du fondement choisi.

### Filtrage bots multi-plateforme

Le SDK iOS ne fournit pas de user-agent. PostHog classe donc actuellement ses
événements natifs comme `Automation`, avec `$virt_is_bot = true`. Un insight
cross-platform doit exclure les bots avec la règle
`$lib = posthog-ios OR $virt_is_bot = false`. Pour un insight web-only,
`$virt_is_bot = false` suffit.

Ne pas ajouter de faux `$user_agent` au payload iOS et ne pas filtrer ces événements
à l'ingestion : les propriétés virtuelles permettent un filtrage rétroactif et
réversible dans les insights. Conserver `filterTestAccounts` et l'exclusion TestFlight
comme filtres séparés.

## Releases

Toutes les apps envoient au même projet PostHog, **Pulpe Webapp** (ID `87621`, qui apparaît dans
son URL). La super property `platform` distingue les événements. L'ancien projet « Pulpe Landing »
(ID `75556`, collecte d'e-mails) ne sert plus. Le backend n'a pas de release.

| App | Déclencheur | Script | Release | En cas d'échec |
| --- | --- | --- | --- | --- |
| Webapp | chaque build Vercel (`vercel.json`) | `frontend/scripts/upload-sourcemaps.js` | `pulpe-webapp` `X.Y.Z` (`frontend/package.json`), sourcemaps et liens GitHub | le build échoue |
| Landing | build Vercel de production (`landing/vercel.json`) | `landing/scripts/create-release.js` | `pulpe-landing` `X.Y.Z`, sans sourcemaps | le déploiement n'est pas bloqué |
| iOS | distribution `channel=release`, après la preuve Apple (`state=valid`), jamais `internal` | `.github/workflows/ios-distribute.yml` | `pulpe-ios` `X.Y.Z+BUILD` | `continue-on-error` : visible dans le run, la distribution reste valide |
| Android | build Gradle de production | plugin `posthog-react-native/expo` (`android/app.config.js`) | posée par le plugin, avec sourcemaps et symboles natifs | le build échoue |

- **Identité d'une release créée par l'API** (landing, iOS) : `project` est le nom stable de
  l'application, `version` sa version, `hash_id` le SHA-512 des deux, et le SHA Git vit dans
  `metadata.git.commit_id`. Un hash déjà pris n'est accepté que si la relecture retourne le même
  projet, la même version et le même hash. La landing ignore les credentials manquants.
- La release iOS précède la soumission App Store : une soumission refusée puis terminée à la main
  livre le même build, qui garde ainsi sa release.
- Aucune annotation PostHog n'est émise, faute d'identité stable : chaque reprise créait un doublon.
- Les dSYM iOS ne sont pas envoyés : `ios/scripts/upload-dsyms.sh` existe, aucun workflow ne
  l'appelle.
- Intégrations PostHog : GitHub (`neogenz/pulpe`, liens vers le code dans les stack traces) et
  Linear (workspace `pulpe`).

## Variables et secrets

| Variable | Où | Valeur / usage |
| --- | --- | --- |
| `POSTHOG_PERSONAL_API_KEY` | Vercel `pulpe-frontend` et `pulpe-landing`, secret GitHub | clé personnelle `phx_...` (pas la clé projet) |
| `POSTHOG_CLI_ENV_ID` | Vercel `pulpe-frontend` et `pulpe-landing` | `87621` |
| `POSTHOG_HOST` | Vercel, optionnel | `https://eu.i.posthog.com` par défaut |
| `POSTHOG_WEBAPP_PROJECT_ID` | secret GitHub | `87621`, release iOS |
| `POSTHOG_CLI_API_KEY` | environnement GitHub `android-distribution` | clé personnelle, build Android |
| `POSTHOG_CLI_PROJECT_ID`, `POSTHOG_CLI_HOST` | `android/eas.json` | build Android |

La clé personnelle se crée dans **Settings → Personal API Keys**, avec les scopes
`error tracking: write` et `organization: read`. L'ID du projet est dans
**Settings → Project variables**. `turbo.json` transmet les variables `POSTHOG_*` au build.

## Erreurs web

`GlobalErrorHandler` capture les erreurs non attrapées ; `PostHogService.captureException`
les autres. Les événements portent `app_version` et `app_commit`.

### Diagnostic HTTP distant en preview

1. Définir `DEBUG_HTTP_FULL=true` uniquement sur le backend Railway de preview,
   puis redéployer.
2. Reproduire avec un compte et des données de test.
3. Relever le `X-Request-Id` du client web ou iOS et filtrer les logs backend
   avec cet identifiant.
4. Remettre `DEBUG_HTTP_FULL=false` et redéployer après le diagnostic.

Le mode détaillé conserve la structure des payloads assainis et tronqués, sans
commande cURL. Authorization, cookies, tokens, mots de passe, PIN, clés,
recherches, textes saisis, montants, soldes et agrégats financiers restent
masqués. Les noms de champs et la structure technique restent visibles. Les
erreurs conservent statut, code, type, request ID et frames fichier/ligne,
jamais leur message brut. Le flag est toujours ignoré en production.

## Données masquées et sourcemaps

- Montants, contenus saisis, secrets, tokens et mots de passe sont retirés avant envoi ; l'UUID
  Supabase, l'e-mail et le prénom restent, pour le support.
- `hidden: true` (`frontend/angular.json`) retire seulement le commentaire qui pointe vers la map :
  les fichiers `.map` sont servis publiquement par `app.pulpe.app`. Le code est open source.

## Stack trace encore minifiée

1. Dans les logs de build Vercel, chercher `PostHog source maps processing completed!`.
2. Dans PostHog (**Settings → Error tracking**), vérifier qu'un symbol set récent existe.
3. Si le script échoue : les trois variables Vercel ci-dessus et les scopes de la clé
   (`Couldn't load credentials` vient d'elles). `No source map files found` : vérifier
   `sourceMap.scripts` dans la configuration production de `frontend/angular.json`.
4. Envoi manuel pour isoler, après un build : `cd frontend && pnpm upload:sourcemaps`.

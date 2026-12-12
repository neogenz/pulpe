---
description: Angular webapp currency display - `pulpe-amount` (adaptatif 0 ou 2 décimales) pour tout montant affiché, dual policy aggregation ('1.0-0') vs ligne ('1.2-2') pour AppCurrencyPipe / CURRENCY_METADATA. Symbole `€`/`CHF` toujours, jamais raw code text. Load when editing components that render monetary amounts.
paths:
  - "frontend/**/*.{ts,html}"
---

# Webapp Currency Formatting

## Rule

NEVER hand-roll currency display in templates. Always route through a shared helper. Apply the dual decimal policy below.

## Montants affichés : `pulpe-amount`

Tout montant à l'écran passe par `pulpe-amount` (`app/ui/amount`, DESIGN.md « Stable Amount Rule »). Son `digits` par défaut `'1.0-2'` est **adaptatif** : 0 décimale sur une valeur ronde (`50 CHF`), 2 sinon (`50.50 CHF`), jamais une seule. Ce défaut remplace `'1.2-2'` pour les lignes (`budget_line`, `transaction`) et `'1.0-0'` pour les balances, `cumulativeBalance`, totaux net worth et hero template. Les pills (`financial-pills`, pipe `number`) suivent la même politique via `hasCents ? '1.2-2' : '1.0-0'`. Ne passer `digits` explicitement que pour un cas qui l'exige. Conséquence voulue : une ligne ronde s'affiche `50 CHF` sur le web et `50.00 CHF` sur iOS.

Le tableau ci-dessous s'applique aux sites qui restent sur `appCurrency` ou sur un `formatNumber` direct.

## Decimal policy (aggregation vs ligne)

| Catégorie                  | Décimales | digitsInfo                           | Exemples                                                                                                                                                                                                                                                            |
| -------------------------- | --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AGGREGATION**            | 0         | `'1.0-0'`                            | hero `disponible`, hero `solde du mois`, pills `Revenus/Dépenses/Épargne`, totaux dashboard, soldes/balances, `consumed` total enveloppe, `remaining` enveloppe, `cumulativeBalance` table, `exceededBy`, cartes mois liste, totaux templates, soldes balance sheet |
| **LIGNE**                  | 2         | `'1.2-2'`                            | montant prévu d'une `budget_line` individuelle, montant d'une `transaction` individuelle, ligne table `Prévu`                                                                                                                                                       |
| **aria-label / VoiceOver** | n/a       | `code` ISO (`EUR`/`CHF`) en raw text | accessibility uniquement — lecteurs d'écran prononcent `EUR` plus clairement que `€`                                                                                                                                                                                |

> **Heuristique**: si le montant est une **somme**, un **total** ou un **solde dérivé** (`amount - consumed`, `consumption.consumed`, `consumption.remaining`, etc.) → aggregation `'1.0-0'`. Si c'est la valeur **directement portée par une seule entité** (un `budget_line.amount`, un `transaction.amount`) → ligne `'1.2-2'`.

> **Exception — montants adaptatifs `'1.0-2'`**: quatre cas partagent la même logique — pas de décimales sur une valeur ronde, décimales seulement si elles portent une information que l'utilisateur doit voir exactement. Toujours **0 ou 2 décimales, jamais une** : `AppCurrencyPipe` lit `'1.0-2'` comme cette politique, pas comme une plage (`1 960,5` → `1 960,50`). Hors du pipe (pipe `number` du layer `ui/`, `formatNumber` direct), choisir `hasCents(value) ? '1.2-2' : '1.0-0'` avec `hasCents` de `pulpe-shared` : un `'1.0-2'` brut y garde une seule décimale.
>
> 1. **Bloc résumé live de l'onboarding `complete-profile`** — le revenu saisi _et_ ses dérivés immédiats `engagé`/`disponible` affichés dans la même rangée — utilise `'1.0-2'` : pas de décimales sur saisie ronde (`15 872 €`), décimales seulement si l'utilisateur en a saisi (`15 872,15 €`). C'est un **écho live de la saisie en cours**, pas un agrégat de dashboard : forcer `engagé`/`disponible` à `'1.0-0'` à côté d'un revenu à 2 décimales casserait la cohérence de la rangée et arrondirait un solde que l'utilisateur voit non-rond. Ne pas les "corriger" en `'1.0-0'`. La même logique couvre les **montants de suggestions de l'onboarding** (chips/boutons `suggestion.amount` de `complete-profile`) : ce sont des montants ronds suggérés, donc `'1.0-2'` (pas de `1 500,00 €` bruité), pas la catégorie ligne `'1.2-2'`.
> 2. **Soldes d'objectif présentés comme un plafond de saisie** utilisent aussi `'1.0-2'`, bien que ce soient des soldes hors onboarding : le sélecteur d'objectif en modes `withdrawal` et `plannedWithdrawal` (`savings-goal-picker-field.ts` — `availableAmount`, aperçu du solde restant, projection avant/après) et l'en-tête de réalisation d'un retrait annoncé (`allocated-transactions/create-dialog/form.ts` — solde confirmé courant et montant restant prévu). Ce ne sont pas des soldes scannés : ce sont des **plafonds actionnables que l'utilisateur doit pouvoir ressaisir à l'identique** — arrondir `112.23 CHF` en `112 CHF` inviterait à taper un montant que le serveur refuserait. Web (`AppCurrencyPipe` + `'1.0-2'`) et iOS (`asAdaptiveCurrency`/`asAdaptiveAmount`) rendent la même chaîne.
> 3. **Montants qui portent l'état d'une prévision** (`consumed`, `remaining`, `exceededBy`) utilisent `'1.0-2'` dans les cartes, la table et les détails. Une différence non nulle qui déclenche l'état « dépassé » doit rester visible (`0.05 CHF`, pas `0 CHF`) ; les montants ronds gardent l'affichage compact (`59 CHF`, pas `59.00 CHF`).
> 4. **Soldes qui portent un verdict ou une action** utilisent `'1.0-2'` : déficit du mois, manque à couvrir, solde du hero et montant proposé pour couvrir avec l'épargne. L'état est décidé au centime et la valeur visible, accessible, préremplie puis envoyée reste identique.
>
> **Hors de ces quatre cas** (bloc résumé onboarding + suggestions, soldes-plafonds de retrait, état d'une prévision, solde portant un verdict ou une action), tout total/solde scanné, pill ou report secondaire reste en aggregation `'1.0-0'`, et toute ligne `budget_line`/`transaction` reste en `'1.2-2'`.

## In `feature/`, `pattern/`, `core/` layers

Use `AppCurrencyPipe` from `@core/currency` with the right digitsInfo:

```html
<!-- Aggregation: hero, pills, totaux, soldes -->
{{ totalAmount | appCurrency: currency() : '1.0-0' }}

<!-- Ligne: budget_line / transaction individuelle -->
{{ line.amount | appCurrency: currency() : '1.2-2' }}
```

This pipe formats the number with the `numberLocale` from `CURRENCY_CONFIG` (CHF uses `de-CH`, which yields the apostrophe `’` group separator — `fr-CH` would produce a space instead) and appends the symbol in **suffix** position, matching the split-typography hero and the iOS app. Produces:

- Aggregation EUR/fr-FR: `1 235 €`
- Aggregation CHF/de-CH: `1’235 CHF`
- Ligne EUR/fr-FR: `1 234,56 €`
- Ligne CHF/de-CH: `1’234.56 CHF`

## In `ui/` layer (cannot import `@core/`)

Two valid options:

1. **Formatted string via shared helper:**

```typescript
import { getCurrencyFormatter } from 'pulpe-shared';
protected readonly formatted = computed(() =>
  getCurrencyFormatter(this.currency()).format(this.amount()),
);
```

2. **Split typography (big number + small suffix)**, used when the hero design needs visual hierarchy:

```typescript
import { CURRENCY_METADATA, type SupportedCurrency } from 'pulpe-shared';

readonly currency = input<SupportedCurrency>('CHF');
protected readonly currencySymbol = computed(
  () => CURRENCY_METADATA[this.currency()].symbol,
);
```

```html
<!-- Aggregation hero: 0 décimales -->
{{ amount() | number: '1.0-0' : locale() }}
<span class="text-small">{{ currencySymbol() }}</span>
```

For aggregations in the `ui/` layer, use `'1.0-0'`. For lines in the `ui/` layer (rare — most line displays live in `feature/`), use `'1.2-2'`.

## Anti-patterns

```html
<!-- ❌ Raw currency CODE as text suffix - produces "878 EUR" instead of "878 €" -->
{{ value | number: '1.0-0' : locale() }} {{ currency() }}

<!-- ❌ Wrong digitsInfo for category — aggregation in 1.2-2 -->
{{ totalConsumed | appCurrency: currency() : '1.2-2' }}
<!-- aggregation -->

<!-- ❌ Wrong digitsInfo for category — ligne in 1.0-0 -->
{{ budgetLine.amount | appCurrency: currency() : '1.0-0' }}
<!-- ligne -->

<!-- ❌ Direct CurrencyPipe natif (bypass de la config centralisée) -->
{{ value | currency: currency() : 'symbol' : '1.0-0' : locale() }}

<!-- ❌ Hardcoded currency code dans une chaîne i18n -->
"Ton compte ≈ {{ amount }} CHF"
<!-- → la string i18n laisse le pipe injecter le symbole : -->
"Ton compte ≈ {{ amount }}"
```

## Always

- **Aggregation `'1.0-0'`** : pills, totaux sans verdict, balances, cumulativeBalance, cartes mois liste, year overview cards, savings summary, widgets, template totals — **sauf les quatre cas adaptatifs `'1.0-2'`** listés dans l'exception ci-dessus.
- **Ligne `'1.2-2'`** : `budget_line.amount`, `transaction.amount`, table cell `Prévu`, dialogs ligne individuelle.
- **Symbole** dans le display (`€`, `CHF`) — JAMAIS raw code `EUR/CHF` text suffix dans une card / hero / pill.
- **Raw code** uniquement dans aria-label, VoiceOver, et phrases de taux (`1 EUR = 0.94 CHF`).
- **i18n strings** ne hardcodent JAMAIS `EUR/CHF/€` en suffixe d'un `{{ amount }}` — le pipe inclut déjà le symbole.

## Why dual policy

Aggregations sont scannées rapidement (hero, pills, listes). Les centimes ajoutent du bruit visuel sans valeur d'information sur des sommes mensuelles à 4-5 chiffres. Les lignes individuelles (transactions, prévisions unitaires) gardent les centimes parce que c'est l'unité comptable de base — la valeur exacte saisie par l'utilisateur.

`CURRENCY_METADATA.symbol` est `€` pour EUR, `CHF` pour CHF — le canonical display.

**Pourquoi un helper plutôt que le `CurrencyPipe` natif** : le pattern de devise natif de `de-CH` place le symbole en **préfixe** (`CHF 1’234.56`). Ni `AppCurrencyPipe` ni `getCurrencyFormatter` n'utilisent `style: 'currency'` — les deux formatent le nombre seul puis concatènent le symbole à la main (`${formatNumber(...)} ${symbol}`), et c'est précisément ce qui le garde en **suffixe**, aligné sur le hero split-typography et sur iOS. Passer par le `CurrencyPipe` natif rendrait donc le symbole du mauvais côté en CHF. Et hand-roller `{{ value | number }} + {{ currency }}` leak le raw ISO code dans l'UI.

`AppCurrencyPipe` formate via `formatNumber` d'`@angular/common` (données CLDR bundlées) plutôt que l'`Intl` natif : l'apostrophe `de-CH` (U+2019) reste ainsi stable d'un environnement à l'autre.

## Reference

- Shared helpers: `shared/src/currency.ts` (`CURRENCY_METADATA`), `shared/src/currency-format.ts` (`getCurrencyFormatter`)
- Core pipe: `frontend/projects/webapp/src/app/core/currency/app-currency.pipe.ts`
- iOS analog: `ios/Pulpe/Shared/Extensions/Decimal+Extensions.swift` (`asCurrency` ↔ `asCompactCurrency`, `asAmount` ↔ `asCompactAmount`, `asAdaptiveCurrency` ↔ `asAdaptiveAmount` for the `'1.0-2'` exception cases above)
- Android analog: `android/src/core/ui/amount-format.ts` (`formatSignedAdaptiveCurrency` for the adaptive cases)

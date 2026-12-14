---
description: Angular webapp currency display - one adaptive policy (0 or 2 decimals, never one) for every displayed amount; `pulpe-amount` for a standalone amount (small unit), `appCurrency` / `formatAppCurrency` / `formatAmount` for an amount inside text. Symbole `€`/`CHF` toujours, code ISO seulement pour le lecteur d'écran. Load when editing components that render monetary amounts.
paths:
  - "frontend/**/*.{ts,html}"
---

# Webapp Currency Formatting

## Rule

Un montant affiché montre ses centimes **s'il en a, et seulement dans ce cas** : `50 CHF`, `50.50 CHF`, jamais `50.00 CHF`, jamais `50.5 CHF`, jamais `51 CHF` pour `50.50`. Cette politique adaptative vaut pour tout montant visible ou lu par le lecteur d'écran, qu'il s'agisse d'une ligne, d'un total ou d'un solde.

Elle remplace l'ancienne double politique (totaux arrondis au franc, lignes toujours en `.00`) : l'arrondi cachait de vrais centimes (une prévision de `12.50` lue `13 CHF`, un report de `0.30` lu `+0 CHF`, un total à `1'235` au-dessus d'un tableau à `1'234.50`), et le `.00` forcé ajoutait du bruit sur des montants ronds. L'adaptatif garde les totaux ronds compacts sans jamais mentir sur un centime.

## Quel outil

| Où est le montant                                                                                              | Outil                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Seul** : chiffre héros, carte, ligne de liste, cellule de tableau, bloc d'un dialogue, puce                  | `<pulpe-amount [value] [currency] />` (`@ui/amount/amount`) : chiffres tabulaires, unité en retrait (`0.65em`)                                                       |
| **Dans un texte** : phrase traduite (`{{ amount }}` dans une clé i18n), snackbar, confirmation, bouton, option | `feature/`, `pattern/`, `core/` : `appCurrency: currency` ou `formatAppCurrency(value, currency)`                                                                    |
| **Dans un texte, couche `ui/`** (ne peut pas importer `@core/`)                                                | `formatAmount(value, currency)` de `@ui/amount/amount`                                                                                                               |
| **Graphique** : infobulle, texte alternatif                                                                    | `formatCurrency` / `formatCurrencyForAria` de `@core/chart/chart-theme` (adaptatifs)                                                                                 |
| **Lecteur d'écran** (`aria-label` construit, VoiceOver)                                                        | même chiffre adaptatif, code ISO (`EUR`/`CHF`) en suffixe : les lecteurs prononcent `EUR` mieux que `€`. Un `pulpe-amount` visible est lu tel quel, avec son symbole |

Aucun de ces outils n'accepte de précision : la règle est décidée à deux endroits seulement, `formatAmountNumber` (`@ui/amount/amount`) et `formatAppCurrency` (`@core/currency`). Le test `app/core/currency/amount-precision-policy.spec.ts` refuse les littéraux `'1.2-2'` et `'1.0-0'` partout ailleurs, sauf les sites listés avec leur raison dans `AMOUNT_PRECISION_EXCEPTIONS` (aujourd'hui des pourcentages, pas des montants).

## Hors pipe

Quand le chiffre doit être séparé de son unité (unité dans la clé i18n, code ISO pour le lecteur d'écran, schéma d'exemple), utiliser `formatAmountNumber(value, locale)` de `@ui/amount/amount`, jamais `formatNumber` ou le pipe `number` directement : un `'1.0-2'` brut garderait une seule décimale (`1 960,5`).

## Conditions d'affichage

Une condition qui affiche ou masque un montant (« reste X », « dont report X », « dépassé de X ») teste la valeur **au centime** (`hasCents`, `Math.round(value * 100)`), jamais une valeur arrondie au franc : un état ne doit jamais être justifié par `0 CHF`.

## Locale et symbole

`appCurrency`, `formatAppCurrency`, `formatAmount` et `pulpe-amount` formatent le nombre avec le `numberLocale` de `CURRENCY_METADATA` (CHF → `de-CH`, apostrophe `’` U+2019 ; EUR → `fr-FR`) via `formatNumber` d'`@angular/common` (données CLDR bundlées, stables d'un environnement à l'autre), puis ajoutent le symbole **en suffixe** : `1’234.56 CHF`, `1 234,56 €`. Le `CurrencyPipe` natif placerait le symbole en préfixe en `de-CH` (`CHF 1’234.56`) : ne pas l'utiliser.

Une clé i18n ne contient jamais `CHF`/`EUR`/`€` à côté de `{{ amount }}` : le formateur apporte déjà le symbole.

## iOS et Android

iOS garde pour l'instant la double politique (`asCompactAmount` pour les totaux, `asAmount` pour les lignes, `asAdaptiveAmount` seulement pour les états). Un même montant rond peut donc s'écrire `50 CHF` sur le web et `50.00 CHF` sur iOS. L'alignement des clients natifs se fait dans leur propre changement.

## Reference

- Composant et helpers `ui/` : `frontend/projects/webapp/src/app/ui/amount/amount.ts` (`Amount`, `formatAmount`, `formatAmountNumber`)
- Pipe et helper texte : `frontend/projects/webapp/src/app/core/currency/app-currency.pipe.ts` (`AppCurrencyPipe`, `formatAppCurrency`)
- Graphiques : `frontend/projects/webapp/src/app/core/chart/chart-theme.ts`
- Garde-fou : `frontend/projects/webapp/src/app/core/currency/amount-precision-policy.spec.ts`
- Métadonnées : `shared/src/currency.ts` (`CURRENCY_METADATA`), `shared/src/money.ts` (`hasCents`)
- iOS : `ios/Pulpe/Shared/Extensions/Decimal+Extensions.swift` ; Android : `android/src/core/ui/amount-format.ts`

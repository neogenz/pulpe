# Chosen separated accounts follow their holder's comparison

- Date: 2026-12-04
- Status: Accepted

## Context

In « Comparer avec mes comptes », a separated account (« Chantier Dupont ») can keep its money on an account the user compares (« Compte pro », through « Son argent est sur »). The balance typed for Compte pro then includes Chantier's 20 000, so Chantier has to be deducted for the comparison to match the budget. Pulpe checks it on its own, and the user can also check or uncheck any separated account by hand with « Choisir ». The same rule runs in three hand-written copies: the web dialog, the iOS flow and the Android sheet (PUL-388).

## Decision

A balance row compares a holder when it is linked to that holder and has a valid amount. When a holder starts being compared, the separated accounts held on it become chosen; when it stops, they become unchosen. A choice made by hand sticks for that account until its holder starts or stops being compared. Changing a valid amount to another valid amount changes nothing. A draft restored after a lock keeps its chosen set as it was.

## Alternatives

- Freeze the whole list after the first choice made by hand: rejected, because removing the Compte pro row then kept Chantier checked and offered to record a false 20 000 expense.
- Recompute the list from the rows on every change: rejected, because the next keystroke would erase a choice made by hand.

## Consequences

- A change to this rule goes to the three copies together, with their tests: `reconcile-accounts-dialog.spec.ts` (web), `ReconcileHeldRowsTests` (iOS) and `reconcile-accounts-sheet.spec.tsx` (Android).
- An account no compared row holds keeps a choice made by hand while holders come and go.

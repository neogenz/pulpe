import { Injectable } from '@nestjs/common';
import { computeSavingsGoalProgress, moneyDifference } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalWithdrawalWrite } from '../domain/savings-goal.entity';
import { toProgressInput } from '../domain/savings-goal.formulas';

/** Un seul nouvel essai : au-delà, l'objectif est disputé, pas ralenti. */
const MAX_ATTEMPTS = 2;

/**
 * La règle de solde des retraits (PUL-329) : on ne sort d'un objectif que ce
 * qu'il contient.
 *
 * Le solde est calculé en clair côté serveur — les colonnes de montant sont
 * chiffrées, PostgreSQL ne peut pas le recalculer pour se défendre seul. La
 * révision lue avec lui voyage donc jusqu'à la RPC, qui refuse d'écrire si
 * quoi que ce soit a bougé entre la validation et l'écriture.
 */
@Injectable()
export class SavingsGoalWithdrawalPolicyService {
  constructor(private readonly repo: SupabaseSavingsGoalRepository) {}

  /**
   * Lit le solde, refuse un prélèvement qui le dépasse, puis exécute `write`
   * avec la révision lue. Une révision devenue périmée — ou un conflit
   * PostgreSQL rejouable — déclenche UNE relecture et un seul nouvel essai :
   * le montant est revalidé contre le solde frais, donc un retrait concurrent
   * qui a vidé le pot ressort en solde insuffisant, pas en conflit trompeur.
   */
  async runAgainstBalance<T>(input: SavingsGoalWithdrawalWrite<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const ledger = await this.repo.findLedger(input.goalId);
      const { confirmed } = computeSavingsGoalProgress(
        toProgressInput(ledger, input.user.payDayOfMonth),
      );
      this.assertSufficient(confirmed, input);

      try {
        return await input.write(ledger.balanceRevision);
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS || !isBalanceConflict(error)) throw error;
        // Le solde relu peut avoir fondu entre-temps : le tour suivant le
        // revalide, donc un retrait concurrent qui a vidé le pot ressort en
        // solde insuffisant et non en conflit, qui ne dirait rien à personne.
      }
    }
  }

  /**
   * Sur une ÉDITION, l'ancien montant est rendu au pot avant l'arbitrage : la
   * comparaison porte sur l'état du monde une fois le retrait remplacé, sinon
   * augmenter un retrait de 10 CHF exigerait de disposer de son montant entier
   * une seconde fois.
   */
  private assertSufficient(
    confirmed: number,
    input: SavingsGoalWithdrawalWrite<unknown>,
  ): void {
    // Rien n'est prélevé : le solde n'a rien à défendre, et la révision porte
    // seule la garantie de concurrence sur ce chemin. Une suppression arrive
    // ici avec `debit: 0` — c'est le geste qui REND l'argent au pot, refuser
    // parce que le stock est déjà négatif laisserait la transaction en
    // cul-de-sac, sans aucun chemin pour la réparer.
    if (input.debit <= 0) return;

    const available = confirmed + (input.creditBack ?? 0);
    if (moneyDifference(input.debit, available) <= 0) return;

    // Le message ne porte AUCUN chiffre : le solde d'un objectif est une donnée
    // financière, et une réponse d'erreur voyage jusque dans les logs.
    throw new BusinessException(
      ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
      undefined,
      {
        operation: 'savingsGoal.withdrawal.assertSufficient',
        entityId: input.goalId,
      },
    );
  }
}

function isBalanceConflict(error: unknown): boolean {
  return (
    error instanceof BusinessException &&
    error.code === ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_CONFLICT.code
  );
}

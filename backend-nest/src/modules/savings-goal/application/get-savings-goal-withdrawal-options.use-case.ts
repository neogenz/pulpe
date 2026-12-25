import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import {
  computeSavingsGoalProgress,
  moneyDifference,
  type SavingsGoalWithdrawalOption,
} from 'pulpe-shared';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { accountCurrency } from '@common/utils/account-currency';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { toProgressInput } from '../domain/savings-goal.formulas';

/**
 * Les objectifs proposables comme origine d'un revenu (PUL-329).
 *
 * Le filtre est ici, pas dans le client : un objectif vide n'est pas une
 * origine, et le client n'a aucun moyen honnête de le savoir — le solde se
 * calcule sur des montants que lui ne déchiffre pas. Les statuts `PAUSED` et
 * `COMPLETED` restent proposés : l'argent y est bien réel, et un objectif
 * atteint est justement celui dont on va se servir.
 */
@Injectable()
export class GetSavingsGoalWithdrawalOptionsUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    @InjectPinoLogger(GetSavingsGoalWithdrawalOptionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    user: AuthenticatedUser,
  ): Promise<SavingsGoalWithdrawalOption[]> {
    const ledgers = await this.repo.findLedgers();
    const currency = accountCurrency(user.currency, this.logger);

    return ledgers
      .map((ledger) => ({
        goalId: ledger.goal.id,
        name: ledger.goal.name,
        status: ledger.goal.status,
        availableAmount: moneyDifference(
          computeSavingsGoalProgress(
            toProgressInput(ledger, user.payDayOfMonth),
          ).confirmed,
          0,
        ),
        currency,
      }))
      .filter((option) => option.availableAmount > 0)
      .sort((a, b) => b.availableAmount - a.availableAmount);
  }
}

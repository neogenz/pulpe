import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  buildSavingsGoalTimeline,
  computeSavingsGoalProgress,
} from 'pulpe-shared';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { SavingsGoalProgressComputation } from '../domain/savings-goal.entity';
import { toProgressInput } from '../domain/savings-goal.formulas';

/**
 * Progression d'un objectif (PUL-8 + PUL-12) — les 11 formules de docs/SAVINGS.md
 * §4 et §10.2 plus la timeline mensuelle (ancrage → cible).
 *
 * Le repo fournit la cible et les contributions DÉCHIFFRÉES ; le calcul est
 * payDay-aware via le payDayOfMonth de l'utilisateur. `computeSavingsGoalProgress`
 * et `buildSavingsGoalTimeline` partagent le MÊME input (lignes/transactions
 * déchiffrées + payDay). Tout est calculé côté serveur — le serveur reste seul
 * propriétaire des formules canoniques.
 */
@Injectable()
export class GetSavingsGoalProgressUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    private readonly templateRepo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(GetSavingsGoalProgressUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
  ): Promise<SavingsGoalProgressComputation> {
    const [ledger, materializedPeriods, defaultTemplateId] = await Promise.all([
      this.repo.findLedger(id),
      this.repo.findMaterializedPeriods(),
      this.templateRepo.findDefaultTemplateId(user.id),
    ]);
    const input = {
      ...toProgressInput(ledger, user.payDayOfMonth),
      materializedPeriods,
      // PUL-316 — combler un trou ne recopie plus une ligne du Mois Type : il
      // crée la prévision liée directement. Seul le modèle par défaut reste
      // nécessaire, pour matérialiser le budget du mois absent — l'horizon
      // cible est vérifié par le calculateur lui-même (via targetDate), pas
      // ici : le conflater ANDait les deux et masquait un mois déjà
      // matérialisé quand l'objectif n'avait pas d'échéance.
      canProvisionMissingPeriods: defaultTemplateId != null,
    };

    const computed = computeSavingsGoalProgress(input);
    const months = buildSavingsGoalTimeline(input);

    this.logger.info(
      {
        savingsGoalId: id,
        userId: user.id,
        operation: 'savingsGoal.progress',
        linkedLineCount: computed.linkedLineCount,
      },
      'Savings goal progress computed',
    );

    return { goal: ledger.goal, computed, months };
  }
}

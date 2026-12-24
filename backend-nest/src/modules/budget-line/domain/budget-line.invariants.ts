import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { BudgetLineCreate, BudgetLineUpdate } from 'pulpe-shared';
import type { BudgetLine, SpreadSourceLine } from './budget-line.entity';

interface PlannedWithdrawalCandidate {
  kind: BudgetLine['kind'];
  recurrence: BudgetLine['recurrence'];
  checkedAt?: string | null;
  savingsGoalId?: string | null;
  sourceSavingsGoalId?: string | null;
}

/** `null` quand la prévision source est valide, sinon la règle enfreinte. */
function plannedWithdrawalRejection(
  dto: PlannedWithdrawalCandidate,
): string | null {
  if (dto.kind !== 'income') {
    return 'only an income can be drawn from a savings goal';
  }
  if (dto.recurrence !== 'one_off') {
    return 'a planned withdrawal is one-off, never recurring';
  }
  if (dto.checkedAt) {
    return 'a planned withdrawal starts unchecked; it is realized by creating the real income';
  }
  if (dto.savingsGoalId) {
    return 'a forecast cannot both feed a savings goal and draw from it';
  }
  return null;
}

export class BudgetLineInvariants {
  static validateCreate(dto: BudgetLineCreate): void {
    if (!dto.budgetId) {
      throw new BusinessException(ERROR_DEFINITIONS.REQUIRED_DATA_MISSING, {
        fields: ['budgetId'],
      });
    }

    if (dto.amount === undefined || dto.amount === null || dto.amount < 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_VALIDATION_FAILED,
        { reason: 'Amount must be greater than or equal to 0' },
      );
    }

    if (!dto.name || dto.name.trim().length === 0) {
      throw new BusinessException(ERROR_DEFINITIONS.REQUIRED_DATA_MISSING, {
        fields: ['name'],
      });
    }

    this.validatePlannedWithdrawal(dto);
  }

  /**
   * Le contrat Zod porte déjà ces règles, mais les outils MCP appellent le cas
   * d'usage sans passer par lui — et une prévision source mal formée fausserait la
   * projection de l'objectif jusqu'à ce que quelqu'un la remarque. Le domaine
   * les rejoue donc pour son propre compte.
   */
  private static validatePlannedWithdrawal(
    dto: PlannedWithdrawalCandidate,
  ): void {
    if (!dto.sourceSavingsGoalId) return;

    const reason = plannedWithdrawalRejection(dto);
    if (!reason) return;

    throw new BusinessException(
      ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID,
      { reason },
    );
  }

  static validateUpdate(dto: BudgetLineUpdate): void {
    if (dto.amount !== undefined && dto.amount < 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_VALIDATION_FAILED,
        { reason: 'Amount must be greater than or equal to 0' },
      );
    }

    if (dto.name !== undefined && dto.name.trim().length === 0) {
      throw new BusinessException(ERROR_DEFINITIONS.REQUIRED_DATA_MISSING, {
        fields: ['name'],
      });
    }
  }

  static validateMergedUpdate(entity: BudgetLine): void {
    this.validateUpdate({
      id: entity.id,
      amount: entity.amount,
      name: entity.name,
    });
    this.validatePlannedWithdrawal(entity);
  }

  static validateTemplateLineIdExists(templateLineId: string | null): void {
    if (!templateLineId) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_VALIDATION_FAILED,
        { reason: 'Budget line has no associated template' },
      );
    }
  }

  /**
   * PUL-17 v1.1 eligibility for total-preserving spread of an EXISTING prévision:
   * only a one-off (Prévu) non-income line that is not already part of a spread
   * group can be smoothed. Recurring/income → NOT_SPREADABLE; a member of a
   * group → ALREADY_SPREAD.
   */
  static validateSpreadFromLineSource(source: SpreadSourceLine): void {
    if (source.recurrence !== 'one_off') {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_SPREADABLE,
        { reason: 'only a one-off (Prévu) line can be smoothed' },
      );
    }

    if (source.kind === 'income') {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_SPREADABLE,
        { reason: 'income lines cannot be smoothed' },
      );
    }

    if (source.spreadGroupId !== null) {
      throw new BusinessException(ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_SPREAD);
    }

    // PUL-292 (CA9): spreading DELETES the source. A line that is half of a
    // Revenu M ↔ Épargne M+1 pair would silently orphan its sibling → reject.
    if (source.savingsWithdrawalGroupId !== null) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_SPREADABLE,
        { reason: 'line belongs to a savings withdrawal pair' },
      );
    }

    // A 0 € line is a valid budget_line (validateCreate accepts amount >= 0) but
    // splitTotalPreserving rejects a non-positive total with a raw Error → reject
    // here with a clean 400 instead of letting it surface as a 500.
    if (source.amount <= 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_SPREADABLE,
        {
          reason: 'only a line with a positive amount can be smoothed',
        },
      );
    }
  }
}

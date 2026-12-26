import { Injectable } from '@nestjs/common';
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
  type LinkedSavingLine,
} from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';

/**
 * PUL-285 CA5 — candidates advisory à l'arrêt de génération : les prévisions
 * liées du cycle courant (payDay-aware) et au-delà, non pointées et non
 * ajustées à la main (CA9). Aucune borne à l'échéance : les lignes générées
 * après `target_date` sont candidates aussi. Lecture pure — aucune écriture ;
 * la conversion en DTO wire appartient au mapper, au boundary HTTP.
 */
@Injectable()
export class GetSavingsGoalFutureLinesUseCase {
  constructor(private readonly repo: SupabaseSavingsGoalRepository) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
    targetDate?: string,
  ): Promise<LinkedSavingLine[]> {
    const { lines } = await this.repo.findLedger(id);
    return selectEligibleSavingsGoalFutureLines(
      lines,
      user.payDayOfMonth ?? null,
      targetDate,
    );
  }
}

/**
 * The first month whose lines a goal can release: the current one, or the one
 * after the target date when it comes later. The month of the target date still
 * contributes.
 */
export function firstReleasablePeriodIndex(
  payDayOfMonth: number | null,
  targetDate?: string,
): number {
  const indexOf = (date: Date) =>
    periodIndex(getBudgetPeriodForDate(date, payDayOfMonth));
  const current = indexOf(new Date());
  return targetDate === undefined
    ? current
    : Math.max(current, indexOf(parseIsoDateLocal(targetDate)) + 1);
}

/** Sélection pure partagée entre preview et PATCH. */
export function selectEligibleSavingsGoalFutureLines(
  lines: LinkedSavingLine[],
  payDayOfMonth: number | null,
  targetDate?: string,
): LinkedSavingLine[] {
  const minPeriodIndex = firstReleasablePeriodIndex(payDayOfMonth, targetDate);
  return lines
    .filter(
      (line) =>
        line.checkedAt == null &&
        line.isManuallyAdjusted !== true &&
        periodIndex(line) >= minPeriodIndex,
    )
    .sort((a, b) => periodIndex(a) - periodIndex(b));
}

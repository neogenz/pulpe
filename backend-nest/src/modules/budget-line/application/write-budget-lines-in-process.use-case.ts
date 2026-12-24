import { Injectable } from '@nestjs/common';
import type { BudgetLineCreate, BudgetLineUpdate } from 'pulpe-shared';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { SpreadFanOutResult } from '../domain/spread-fan-out.entity';
import type { BudgetLine } from '../domain/budget-line.entity';
import { FindBudgetLineUseCase } from './find-budget-line.use-case';
import { CreateBudgetLineUseCase } from './create-budget-line.use-case';
import { UpdateBudgetLineUseCase } from './update-budget-line.use-case';
import { ToggleBudgetLineCheckUseCase } from './toggle-budget-line-check.use-case';
import { SpreadBudgetLineFromLineUseCase } from './spread-budget-line-from-line.use-case';

/** Prévision writes, for in-process consumers that have no HTTP request. */
@Injectable()
export class WriteBudgetLinesInProcessUseCase {
  constructor(
    private readonly findBudgetLine: FindBudgetLineUseCase,
    private readonly createBudgetLine: CreateBudgetLineUseCase,
    private readonly updateBudgetLine: UpdateBudgetLineUseCase,
    private readonly toggleBudgetLineCheck: ToggleBudgetLineCheckUseCase,
    private readonly spreadFromLine: SpreadBudgetLineFromLineUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  /** Lu avant une écriture qui raisonne en ajout/retrait, comme les tags. */
  find(id: string): Promise<BudgetLine> {
    return this.findBudgetLine.execute(id, this.session.user);
  }

  create(dto: BudgetLineCreate): Promise<BudgetLine> {
    return this.createBudgetLine.execute(dto, this.session.user);
  }

  /**
   * An agent edit of a value field marks the line `isManuallyAdjusted`
   * (BUSINESS_RULES: no longer overwritten by Mois Type propagation); a
   * tags-only patch does not.
   */
  update(id: string, patch: BudgetLineUpdate): Promise<BudgetLine> {
    // An agent edit of a value is a manual adjustment, like the web and iOS
    // edit forms: Mois Type propagation and a goal stop leave the line alone.
    // A tags-only patch is not one: tagging must not freeze a forecast.
    const editsValue = Object.entries(patch).some(
      ([key, value]) => key !== 'id' && key !== 'tagIds' && value !== undefined,
    );
    return this.updateBudgetLine.execute(
      id,
      editsValue ? { ...patch, isManuallyAdjusted: true } : patch,
      this.session.user,
    );
  }

  /** Pointe ou dépointe : le même geste dans les deux sens. */
  toggleCheck(id: string): Promise<BudgetLine> {
    return this.toggleBudgetLineCheck.execute(id, this.session.user);
  }

  /** Lisse une prévision existante sur les mois donnés. */
  spread(
    id: string,
    periods: { month: number; year: number }[],
  ): Promise<SpreadFanOutResult> {
    return this.spreadFromLine.execute(id, { periods }, this.session.user);
  }
}

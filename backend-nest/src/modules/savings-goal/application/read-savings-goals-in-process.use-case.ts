import { Injectable } from '@nestjs/common';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type {
  SavingsGoal,
  SavingsGoalProgressComputation,
} from '../domain/savings-goal.entity';
import { FindAllSavingsGoalsUseCase } from './find-all-savings-goals.use-case';
import { GetSavingsGoalProgressUseCase } from './get-savings-goal-progress.use-case';

/** Goals and projection, for in-process consumers that have no HTTP params. */
@Injectable()
export class ReadSavingsGoalsInProcessUseCase {
  constructor(
    private readonly findAll: FindAllSavingsGoalsUseCase,
    private readonly progress: GetSavingsGoalProgressUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  list(): Promise<SavingsGoal[]> {
    return this.findAll.execute(this.session.user);
  }

  /** Throws SAVINGS_GOAL_NOT_FOUND for a missing or foreign goal. */
  outlook(goalId: string): Promise<SavingsGoalProgressComputation> {
    return this.progress.execute(goalId, this.session.user);
  }
}

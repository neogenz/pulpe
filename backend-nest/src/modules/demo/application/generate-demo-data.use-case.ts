import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  DEMO_REPOSITORY,
  type DemoRepositoryPort,
} from '../domain/ports/demo-repository.port';
import type {
  DemoSeededBudget,
  DemoSeededBudgetLine,
  DemoSeededSavingsGoal,
  DemoSeededTemplate,
  DemoSeededTemplateLine,
} from '../domain/demo.entity';
import { DEMO_SAVINGS_GOAL_SPECS } from '../domain/demo.constants';
import {
  buildBudgetLineSeeds,
  buildBudgetSeeds,
  buildSavingsGoalSeeds,
  buildTemplateSeeds,
} from '../domain/demo-seed.builders';
import { buildTransactionSeeds } from '../domain/demo-transaction-seeds';

@Injectable()
export class GenerateDemoDataUseCase {
  constructor(
    @Inject(DEMO_REPOSITORY) private readonly repo: DemoRepositoryPort,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @InjectPinoLogger(GenerateDemoDataUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * The clock is read once, here: the budget window, the pointage boundary, the
   * lissage window and the goal horizons must all agree on which month is the
   * current one, and a seed straddling midnight would otherwise disagree with
   * itself.
   */
  async execute(
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    this.logger.info({ userId }, 'Starting demo data generation');
    const currentDate = new Date();

    const templates = await this.seedTemplates(userId, supabase);
    const templateLines = await this.seedTemplateLines(
      userId,
      templates,
      supabase,
    );
    const budgets = await this.seedBudgets(
      userId,
      templates,
      currentDate,
      supabase,
    );
    const budgetLines = await this.seedBudgetLines(
      userId,
      budgets,
      templateLines,
      currentDate,
      supabase,
    );
    await this.seedTransactions(
      userId,
      budgets,
      budgetLines,
      currentDate,
      supabase,
    );
    await this.seedSavingsGoals(
      userId,
      budgetLines,
      templateLines,
      currentDate,
      supabase,
    );

    await this.recalculateAllBudgetBalances(budgets);
    this.logger.info(
      { userId, count: budgets.length },
      'Budget balances recalculated',
    );

    this.logger.info({ userId }, 'Demo data generation completed');
  }

  private async seedTemplates(
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededTemplate[]> {
    const templates = await this.repo.insertTemplates(
      buildTemplateSeeds(userId),
      supabase,
    );
    this.logger.info({ userId, count: templates.length }, 'Templates created');
    return templates;
  }

  private async seedTemplateLines(
    userId: string,
    templates: DemoSeededTemplate[],
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededTemplateLine[]> {
    const [standard, vacations, savings, holidays] = templates;
    const templateLines = await this.repo.insertCanonicalTemplateLines(
      {
        standardId: standard.id,
        vacationId: vacations.id,
        savingsId: savings.id,
        holidayId: holidays.id,
      },
      userId,
      supabase,
    );
    this.logger.info(
      { userId, count: templateLines.length },
      'Template lines created',
    );
    return templateLines;
  }

  private async seedBudgets(
    userId: string,
    templates: DemoSeededTemplate[],
    currentDate: Date,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededBudget[]> {
    const budgets = await this.repo.insertBudgets(
      buildBudgetSeeds(userId, templates, currentDate),
      supabase,
    );
    this.logger.info({ userId, count: budgets.length }, 'Budgets created');
    return budgets;
  }

  private async seedBudgetLines(
    userId: string,
    budgets: DemoSeededBudget[],
    templateLines: DemoSeededTemplateLine[],
    currentDate: Date,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededBudgetLine[]> {
    const budgetLineSeeds = buildBudgetLineSeeds(
      budgets,
      templateLines,
      currentDate,
    );
    const seededLines = await this.repo.insertBudgetLines(
      budgetLineSeeds,
      userId,
      supabase,
    );
    this.logger.info(
      { userId, count: budgetLineSeeds.length },
      'Budget lines created',
    );
    return seededLines;
  }

  private async seedTransactions(
    userId: string,
    budgets: DemoSeededBudget[],
    budgetLines: DemoSeededBudgetLine[],
    currentDate: Date,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    const transactionSeeds = buildTransactionSeeds(
      budgets,
      budgetLines,
      currentDate,
    );
    await this.repo.insertTransactions(transactionSeeds, userId, supabase);
    this.logger.info(
      { userId, count: transactionSeeds.length },
      'Transactions created',
    );
  }

  private async seedSavingsGoals(
    userId: string,
    budgetLines: DemoSeededBudgetLine[],
    templateLines: DemoSeededTemplateLine[],
    currentDate: Date,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    const goals = await this.repo.insertSavingsGoals(
      buildSavingsGoalSeeds(userId, currentDate),
      userId,
      supabase,
    );
    this.logger.info({ userId, count: goals.length }, 'Savings goals created');

    for (const goal of goals) {
      await this.linkEnvelopesFeeding(
        goal,
        budgetLines,
        templateLines,
        supabase,
      );
    }
  }

  private async linkEnvelopesFeeding(
    goal: DemoSeededSavingsGoal,
    budgetLines: DemoSeededBudgetLine[],
    templateLines: DemoSeededTemplateLine[],
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    const spec = DEMO_SAVINGS_GOAL_SPECS.find((s) => s.name === goal.name);
    const envelopeName = spec?.envelopeName;
    if (!envelopeName) return;

    const feedsGoal = (line: { kind: string; name: string }) =>
      line.kind === 'saving' && line.name === envelopeName;

    await this.repo.linkBudgetLinesToSavingsGoal(
      budgetLines.filter(feedsGoal).map((line) => line.id),
      goal.id,
      supabase,
    );

    /**
     * Only an open-ended goal reaches the Mois Type. A dated one materialises
     * bounded `one_off` prévisions and poses nothing there (`SAVINGS.md` §3.5):
     * a recurrence would carry it for life and falsify the model's net balance
     * past the deadline. Tagging the Mois Type is what makes the link survive
     * the months the seed does not cover (§3.2).
     */
    if (spec.monthsUntilTarget !== null) return;

    await this.repo.linkTemplateLinesToSavingsGoal(
      templateLines.filter(feedsGoal).map((line) => line.id),
      goal.id,
      supabase,
    );
  }

  private async recalculateAllBudgetBalances(
    budgets: DemoSeededBudget[],
  ): Promise<void> {
    // Each ending balance depends only on its own budget (the rollover is
    // derived at read time), so the recalculations are independent.
    await Promise.all(
      budgets.map((budget) => this.budgetRecalculation.recalculate(budget.id)),
    );
  }
}

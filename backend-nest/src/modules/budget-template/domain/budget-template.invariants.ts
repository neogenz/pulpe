import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { assertNameNotBlank } from '@common/utils/required-name';
import type { TemplateLineUpdate } from 'pulpe-shared';

export const MAX_TEMPLATES_PER_USER = 5;

export class BudgetTemplateInvariants {
  static validateTemplateLimit(count: number): void {
    if (count >= MAX_TEMPLATES_PER_USER) {
      throw new BusinessException(ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED, {
        limit: MAX_TEMPLATES_PER_USER,
      });
    }
  }

  /** A tiny amount an assistant tool converts can round to 0. */
  static validateLine({
    name,
    amount,
  }: Pick<TemplateLineUpdate, 'name' | 'amount'>): void {
    assertNameNotBlank(name);
    if (amount !== undefined && amount <= 0) {
      throw new BusinessException(ERROR_DEFINITIONS.VALIDATION_FAILED, {
        reason: 'Amount must be greater than 0',
      });
    }
  }

  static validateTemplateNotUsed(
    templateId: string,
    budgets: readonly { month: number; year: number }[],
  ): void {
    if (budgets.length > 0) {
      throw new BusinessException(ERROR_DEFINITIONS.TEMPLATE_IN_USE, {
        id: templateId,
        months: budgets.map((b) => `${b.month}/${b.year}`).join(', '),
      });
    }
  }
}

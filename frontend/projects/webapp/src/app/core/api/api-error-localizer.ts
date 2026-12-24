import { Service, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import type { ApiErrorCode } from 'pulpe-shared';
import {
  CLIENT_ERROR_CODES,
  type ApiError,
  type ClientErrorCode,
} from './api-error';

type LocalizableCode = ApiErrorCode | ClientErrorCode | `ERR_${string}`;

const CODE_KEY_MAP = {
  ERR_BUDGET_NOT_FOUND: 'apiError.budgetNotFound',
  ERR_BUDGET_CREATE_FAILED: 'apiError.budgetCreationFailed',
  ERR_BUDGET_UPDATE_FAILED: 'apiError.budgetUpdateFailed',
  ERR_BUDGET_ALREADY_EXISTS: 'apiError.budgetAlreadyExists',
  ERR_TARGET_BUDGET_NOT_FOUND: 'apiError.targetBudgetNotFound',
  ERR_BUDGET_LINE_NOT_FOUND: 'apiError.budgetLineNotFound',
  ERR_BUDGET_LINE_CREATE_FAILED: 'apiError.budgetLineCreationFailed',
  ERR_BUDGET_LINE_UPDATE_FAILED: 'apiError.budgetLineUpdateFailed',
  ERR_BUDGET_LINE_DELETE_FAILED: 'apiError.budgetLineDeleteFailed',
  ERR_BUDGET_LINE_SPREAD_RECALCULATION_FAILED:
    'apiError.budgetLineSpreadRecalculationFailed',
  ERR_SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND:
    'apiError.savingsWithdrawalGroupNotFound',
  ERR_SAVINGS_WITHDRAWAL_CONFLICT: 'apiError.savingsWithdrawalConflict',
  ERR_SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE:
    'apiError.savingsWithdrawalMonthUnprovisionable',
  ERR_SAVINGS_WITHDRAWAL_RECALCULATION_FAILED:
    'apiError.savingsWithdrawalRecalculationFailed',
  ERR_TRANSACTION_NOT_FOUND: 'apiError.transactionNotFound',
  ERR_TRANSACTION_CREATE_FAILED: 'apiError.transactionCreationFailed',
  ERR_TRANSACTION_UPDATE_FAILED: 'apiError.transactionUpdateFailed',
  ERR_TRANSACTION_DELETE_FAILED: 'apiError.transactionDeleteFailed',
  ERR_TRANSACTION_ALREADY_CHECKED: 'apiError.transactionAlreadyChecked',
  ERR_TRANSACTION_ALLOCATED: 'apiError.transactionAllocated',
  ERR_TRANSACTION_IMPORT_FILE_MISSING: 'apiError.transactionImportFileMissing',
  ERR_TRANSACTION_IMPORT_INVALID: 'apiError.transactionImportInvalid',
  ERR_TRANSACTION_IMPORT_CONFLICT: 'apiError.transactionImportConflict',
  ERR_TRANSACTION_IMPORT_FAILED: 'apiError.transactionImportFailed',
  ERR_TRANSACTION_IMPORT_RECALCULATION_FAILED:
    'apiError.transactionImportRecalculationFailed',
  ERR_BUDGET_LINE_ALREADY_CHECKED: 'apiError.budgetLineAlreadyChecked',
  ERR_BUDGET_LINE_NOT_POSTPONABLE: 'apiError.budgetLineNotPostponable',
  ERR_BUDGET_LINE_HAS_TRANSACTIONS: 'apiError.budgetLineHasTransactions',
  ERR_CONCURRENT_MODIFICATION: 'apiError.concurrentModification',
  ERR_TEMPLATE_NOT_FOUND: 'apiError.templateNotFound',
  ERR_TEMPLATE_CREATE_FAILED: 'apiError.templateCreationFailed',
  ERR_TEMPLATE_UPDATE_FAILED: 'apiError.templateUpdateFailed',
  ERR_SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED:
    'apiError.savingsGoalBaselineRecalculationFailed',
  ERR_SAVINGS_GOAL_LINE_OUTSIDE_HORIZON:
    'apiError.savingsGoalLineOutsideHorizon',
  ERR_SAVINGS_GOAL_PLAN_CONFLICT: 'apiError.savingsGoalPlanConflict',
  ERR_SAVINGS_GOAL_PLAN_LINE_INVALID: 'apiError.savingsGoalPlanLineInvalid',
  ERR_SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE:
    'apiError.savingsGoalPlanMonthUnprovisionable',
  ERR_SAVINGS_GOAL_PLAN_APPLY_FAILED: 'apiError.savingsGoalPlanApplyFailed',
  ERR_SAVINGS_GOAL_GENERATION_STOP_CONFLICT:
    'apiError.savingsGoalGenerationStopConflict',
  ERR_SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID:
    'apiError.savingsGoalGenerationStopLineInvalid',
  ERR_SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED:
    'apiError.savingsGoalGenerationStopRecalculationFailed',
  ERR_SAVINGS_GOAL_RECONCILIATION_REQUIRED:
    'apiError.savingsGoalReconciliationRequired',
  ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT:
    'apiError.savingsGoalReconciliationConflict',
  ERR_SAVINGS_GOAL_RECONCILIATION_FAILED:
    'apiError.savingsGoalReconciliationFailed',
  ERR_SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED:
    'apiError.savingsGoalReconciliationRecalculationFailed',
  ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED:
    'apiError.savingsGoalDeletionImpactChanged',
  ERR_SAVINGS_GOAL_DELETION_RECALCULATION_FAILED:
    'apiError.savingsGoalDeletionRecalculationFailed',
  ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE:
    'apiError.savingsGoalWithdrawalInsufficientBalance',
  ERR_SAVINGS_GOAL_WITHDRAWAL_CONFLICT:
    'apiError.savingsGoalWithdrawalConflict',
  ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID:
    'apiError.savingsGoalWithdrawalTransactionInvalid',
  ERR_ASSET_NOT_FOUND: 'apiError.assetNotFound',
  ERR_ASSET_CATEGORY_NOT_FOUND: 'apiError.assetCategoryNotFound',
  ERR_ASSET_CATEGORY_NOT_EMPTY: 'apiError.assetCategoryNotEmpty',
  ERR_ASSET_CATEGORY_DUPLICATE: 'apiError.assetCategoryDuplicate',
  ERR_ASSET_VALUE_INVALID: 'apiError.assetValueInvalid',
  ERR_ASSET_FETCH_FAILED: 'apiError.assetFetchFailed',
  ERR_ASSET_CREATE_FAILED: 'apiError.assetCreateFailed',
  ERR_ASSET_UPDATE_FAILED: 'apiError.assetUpdateFailed',
  ERR_ASSET_DELETE_FAILED: 'apiError.assetDeleteFailed',
  ERR_ASSET_FUNDING_NEEDS_BUDGET: 'apiError.assetFundingNeedsBudget',
  ERR_TAG_ALREADY_EXISTS: 'apiError.tagAlreadyExists',
  ERR_USER_PROFILE_UPDATE_FAILED: 'apiError.profileUpdateFailed',
  ERR_VALIDATION_FAILED: 'apiError.validationFailed',
  ERR_AUTH_UNAUTHORIZED: 'apiError.unauthorized',
  ERR_RECOVERY_KEY_INVALID: 'apiError.recoveryKeyInvalid',
  ERR_RECOVERY_KEY_NOT_CONFIGURED: 'apiError.recoveryKeyNotConfigured',
  [CLIENT_ERROR_CODES.ZOD_PARSE_ERROR]: 'apiError.clientValidationFailed',
} as const satisfies Partial<Record<LocalizableCode, string>>;

@Service()
export class ApiErrorLocalizer {
  readonly #transloco = inject(TranslocoService);

  localizeApiError(error: ApiError): string {
    if (error.status === 429) {
      return this.#transloco.translate('apiError.rateLimited');
    }
    if (error.code && error.code in CODE_KEY_MAP) {
      const key = CODE_KEY_MAP[error.code as keyof typeof CODE_KEY_MAP];
      return this.#transloco.translate(key);
    }
    return this.#transloco.translate('apiError.generic');
  }
}

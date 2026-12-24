import { HttpStatus } from '@nestjs/common';
import type { API_ERROR_CODES } from 'pulpe-shared';

export interface ErrorDefinition {
  code: string;
  message: (details?: Record<string, unknown>) => string;
  httpStatus: HttpStatus;
}

type ErrorAnswer = Omit<ErrorDefinition, 'code'>;

/** The code a client receives is the name of the definition: `ERR_<name>`. */
const defineErrors = <Name extends string>(
  definitions: Record<Name, ErrorAnswer>,
) =>
  Object.fromEntries(
    Object.entries<ErrorAnswer>(definitions).map(([name, definition]) => [
      name,
      { code: `ERR_${name}`, ...definition },
    ]),
  ) as { [K in Name]: ErrorDefinition & { code: `ERR_${K}` } };

type ClientCodes = Omit<typeof API_ERROR_CODES, 'MAINTENANCE'>;

export const ERROR_DEFINITIONS = defineErrors({
  // Generic Errors
  INTERNAL_SERVER: {
    message: () => 'Internal server error',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  REQUIRED_DATA_MISSING: {
    message: (details) =>
      details?.fields
        ? `Required data missing: ${(details.fields as string[]).join(', ')}`
        : 'Required data missing',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  UNKNOWN: {
    message: () => 'An unknown error occurred',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Auth Errors
  AUTH_TOKEN_MISSING: {
    message: () => 'Authentication token missing',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_TOKEN_INVALID: {
    message: () => 'Invalid authentication token',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_UNAUTHORIZED: {
    message: () => 'Unauthorized',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_CLIENT_KEY_MISSING: {
    message: () => 'Client encryption key missing',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  AUTH_CLIENT_KEY_INVALID: {
    message: () => 'Client encryption key is invalid',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_NOT_CONFIGURED: {
    message: () => 'No recovery key configured for this account',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_INVALID: {
    message: () => 'Invalid recovery key',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_ALREADY_EXISTS: {
    message: () => 'A recovery key already exists for this account',
    httpStatus: HttpStatus.CONFLICT,
  },
  // MCP agent connector
  MCP_AUTHORIZATION_UNPROCESSABLE: {
    // Expired, consumed or unknown authorization id: one message, nothing leaks.
    message: () => 'Authorization request cannot be processed',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  MCP_CONNECTION_OPERATION_FAILED: {
    // Reads, writes and revocations share it: the exact operation travels
    // in the log context, not in the code the caller sees.
    message: () => 'Agent connection operation failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  MCP_CONNECTION_NOT_FOUND: {
    message: () => 'Agent connection not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ENCRYPTION_KEY_CHECK_FAILED: {
    message: () => 'Client key verification failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ENCRYPTION_DECRYPT_FAILED: {
    message: () => 'Unable to process encrypted data',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_SAME_KEY: {
    message: () => 'New client key must be different from the old one',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ENCRYPTION_REKEY_PARTIAL_FAILURE: {
    message: () => 'Re-encryption succeeded but recovery key wrapping failed.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_REKEY_FAILED: {
    message: () =>
      'Re-encryption failed. Data remains encrypted with the previous key.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_REPOSITORY_FAILURE: {
    message: () => 'Encryption key store unavailable',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Budget Errors
  BUDGET_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Budget with ID '${details.id}' not found`
        : 'Budget not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  BUDGET_CREATE_FAILED: {
    message: (details) =>
      details?.reason
        ? `Failed to create budget: ${details.reason}`
        : 'Failed to create budget',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update budget with ID '${details.id}'`
        : 'Failed to update budget',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_FETCH_FAILED: {
    message: () => 'Failed to fetch budgets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_ALREADY_EXISTS: {
    message: (details) =>
      details?.month && details?.year
        ? `A budget already exists for month ${details.month}/${details.year}`
        : 'A budget already exists for this month',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_UNKNOWN_SPARSE_FIELDS: {
    message: (details) =>
      `Unknown sparse fields: ${details?.fields ?? 'unknown'}`,
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  BUDGET_GENERATE_FAILED: {
    message: () => 'Failed to generate budgets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TARGET_BUDGET_NOT_FOUND: {
    // Clients (web/iOS) render their own localized "Crée d'abord le budget de
    // [mois+1]" from the error code; this message is for API consumers/logs.
    message: () => 'Le budget du mois suivant doit exister avant de reporter',
    httpStatus: HttpStatus.CONFLICT,
  },
  // Refusals are French: the MCP controller forwards messages under 500 to the agent.
  BUDGET_NOT_DELETABLE: {
    message: () => 'Seuls les mois à venir peuvent être supprimés',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_DELETION_LINKS_UNCONFIRMED: {
    message: () =>
      "Ce mois est lié à d'autres mois ou à un objectif d'épargne : confirme la suppression de ces liens",
    httpStatus: HttpStatus.CONFLICT,
  },

  // Template Errors
  TEMPLATE_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Template with ID '${details.id}' not found`
        : 'Template not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TEMPLATE_CREATE_FAILED: {
    message: () => 'Failed to create template',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update template with ID '${details.id}'`
        : 'Failed to update template',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_FETCH_FAILED: {
    message: () => 'Failed to fetch templates',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINE_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Template line with ID '${details.id}' not found`
        : 'Template line not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TEMPLATE_LINE_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update template line with ID '${details.id}'`
        : 'Failed to update template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINE_FETCH_FAILED: {
    message: () => 'Failed to fetch template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LIMIT_EXCEEDED: {
    message: (details) =>
      details?.limit
        ? `Template limit of ${details.limit} exceeded`
        : 'Template limit exceeded',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TEMPLATE_IN_USE: {
    message: (details) => {
      const base = details?.id
        ? `Template with ID '${details.id}' is in use and cannot be deleted`
        : 'Template is in use and cannot be deleted';
      return details?.months ? `${base}. Used by: ${details.months}` : base;
    },
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Transaction Errors
  TRANSACTION_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Transaction with ID '${details.id}' not found`
        : 'Transaction not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TRANSACTION_CREATE_FAILED: {
    message: () => 'Failed to create transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update transaction with ID '${details.id}'`
        : 'Failed to update transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_DELETE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to delete transaction with ID '${details.id}'`
        : 'Failed to delete transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_FETCH_FAILED: {
    message: () => 'Failed to fetch transactions',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_VALIDATION_FAILED: {
    message: (details) =>
      details?.reason
        ? `Transaction validation failed: ${details.reason}`
        : 'Transaction validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_ALREADY_EXISTS: {
    message: (details) =>
      details?.id
        ? `Transaction with ID '${details.id}' already exists`
        : 'Transaction already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_ALREADY_CHECKED: {
    message: () => 'Une transaction pointée ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_ALLOCATED: {
    message: () =>
      'Une transaction allouée à une enveloppe ne peut pas être reportée seule',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_NOT_SPREADABLE: {
    message: (details) =>
      details?.reason
        ? `Transaction cannot be smoothed: ${details.reason}`
        : 'Only a free (unallocated) expense or saving transaction can be smoothed; allocated transactions derive from their parent envelope.',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Transaction import (PUL-25)
  TRANSACTION_IMPORT_FILE_MISSING: {
    message: () => 'A bank export file is required in the "file" field',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_IMPORT_INVALID: {
    message: (details) =>
      details?.errorCount
        ? `The bank export has ${details.errorCount} blocking error(s); nothing was imported`
        : details?.reason
          ? `An import decision no longer applies (${details.reason}); nothing was imported`
          : 'The bank export has blocking errors; nothing was imported',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  TRANSACTION_IMPORT_CONFLICT: {
    message: () =>
      'Some operations of this file were imported in the meantime; nothing was imported',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_IMPORT_FAILED: {
    message: () => 'Failed to import the bank export; nothing was imported',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_IMPORT_RECALCULATION_FAILED: {
    message: () =>
      'The operations were imported, but budget balances could not be refreshed. Reload without importing the file again.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Tag Errors (PUL-18)
  TAG_NOT_FOUND: {
    message: (details) =>
      details?.id ? `Tag with ID '${details.id}' not found` : 'Tag not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TAG_CREATE_FAILED: {
    message: () => 'Failed to create tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update tag with ID '${details.id}'`
        : 'Failed to update tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_DELETE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to delete tag with ID '${details.id}'`
        : 'Failed to delete tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_FETCH_FAILED: {
    message: () => 'Failed to fetch tags',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_ALREADY_EXISTS: {
    message: (details) =>
      details?.name
        ? `A tag named '${details.name}' already exists`
        : 'A tag with this name already exists',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Net worth Errors (PUL-366). The *_FAILED codes cover assets, categories and
  // snapshots alike: `details.entity` names which one in the message.
  ASSET_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Asset with ID '${details.id}' not found`
        : 'Asset not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ASSET_CATEGORY_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Asset category with ID '${details.id}' not found`
        : 'Asset category not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ASSET_CATEGORY_NOT_EMPTY: {
    message: () =>
      'Asset category still holds assets; move or delete them first',
    httpStatus: HttpStatus.CONFLICT,
  },
  ASSET_CATEGORY_DUPLICATE: {
    message: (details) =>
      details?.name
        ? `An asset category named '${details.name}' already exists`
        : 'An asset category with this name already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  ASSET_VALUE_INVALID: {
    message: (details) =>
      details?.reason
        ? `Invalid asset value: ${details.reason}`
        : 'Invalid asset value',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ASSET_FUNDING_NEEDS_BUDGET: {
    message: () => 'Budget funding needs a budget for the current month',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ASSET_FETCH_FAILED: {
    message: () => 'Failed to fetch assets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_CREATE_FAILED: {
    message: (details) => `Failed to create ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_UPDATE_FAILED: {
    message: (details) => `Failed to update ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_DELETE_FAILED: {
    message: (details) => `Failed to delete ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Account reconciliation
  RECONCILIATION_BUDGET_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Budget with ID '${details.id}' not found`
        : 'Budget not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // Budget Line Errors
  BUDGET_LINE_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Budget line with ID '${details.id}' not found`
        : 'Budget line not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  BUDGET_LINE_CREATE_FAILED: {
    message: () => 'Failed to create budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update budget line with ID '${details.id}'`
        : 'Failed to update budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_DELETE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to delete budget line with ID '${details.id}'`
        : 'Failed to delete budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_FETCH_FAILED: {
    message: () => 'Failed to fetch budget lines',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Savings Goal Errors
  SAVINGS_GOAL_NOT_FOUND: {
    message: (details) =>
      details?.id
        ? `Savings goal with ID '${details.id}' not found`
        : 'Savings goal not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  SAVINGS_GOAL_CREATE_FAILED: {
    message: () => 'Failed to create savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED: {
    message: () =>
      'The savings goal and its monthly baseline were saved, but budget balances could not be refreshed. Reload without recreating the goal.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_UPDATE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to update savings goal with ID '${details.id}'`
        : 'Failed to update savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_DELETE_FAILED: {
    message: (details) =>
      details?.id
        ? `Failed to delete savings goal with ID '${details.id}'`
        : 'Failed to delete savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_FETCH_FAILED: {
    message: () => 'Failed to fetch savings goals',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_LINE_OUTSIDE_HORIZON: {
    message: () => 'One or more savings periods fall after the goal deadline.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_DELETION_IMPACT_CHANGED: {
    message: () =>
      'The deletion impact changed since it was previewed. Reload the preview.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_DELETION_RECALCULATION_FAILED: {
    message: () =>
      'The savings goal was deleted, but budget balances could not be refreshed. Reload without retrying the deletion.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal plan apply (PUL-12 — POST /savings-goals/:id/plan)
  SAVINGS_GOAL_PLAN_LINE_INVALID: {
    message: () =>
      'One or more plan lines are no longer linked to this goal. Refresh and re-simulate.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE: {
    message: () =>
      'One or more plan months cannot be created from the default template.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_PLAN_CONFLICT: {
    message: () => 'The plan changed since you simulated it. Re-simulate.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_PLAN_APPLY_FAILED: {
    message: () => 'Failed to apply the savings goal plan',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal generation stop (PUL-285 — POST /savings-goals/:id/generation-stop)
  SAVINGS_GOAL_GENERATION_STOP_FAILED: {
    message: () => 'Failed to apply the generation stop decision',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED: {
    message: () =>
      'The generation stop decision was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_GENERATION_STOP_CONFLICT: {
    message: () =>
      'The linked prévisions changed since you listed them. Refresh and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID: {
    message: () =>
      'One or more prévisions are no longer linked to this goal. Refresh the list.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_RECONCILIATION_REQUIRED: {
    message: () =>
      'Advancing this deadline requires a freeze or remove decision for the linked prévisions.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_RECONCILIATION_CONFLICT: {
    message: () =>
      'The linked prévisions changed since the reconciliation preview. Refresh and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_RECONCILIATION_FAILED: {
    message: () => 'Failed to reconcile the savings goal deadline',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal withdrawals (PUL-329 — an income sourced from a goal)
  SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE: {
    // No amount in the message: it would leak a financial figure into logs and
    // error trackers. The client already knows what it asked for and reads the
    // available balance from the options endpoint.
    message: () =>
      'This savings goal does not hold enough to cover that amount.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_WITHDRAWAL_CONFLICT: {
    message: () =>
      'The savings goal balance changed while saving. Reload and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID: {
    message: (details) =>
      details?.reason
        ? `Invalid savings goal withdrawal: ${details.reason}`
        : 'Invalid savings goal withdrawal',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED: {
    message: () =>
      'The deadline reconciliation was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_VALIDATION_FAILED: {
    message: (details) =>
      details?.reason
        ? `Budget line validation failed: ${details.reason}`
        : 'Budget line validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  BUDGET_LINE_ALREADY_EXISTS: {
    message: (details) =>
      details?.id
        ? `Budget line with ID '${details.id}' already exists`
        : 'Budget line already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_ALREADY_CHECKED: {
    message: () => 'Une prévision pointée ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_NOT_POSTPONABLE: {
    message: () =>
      'Seule une prévision ponctuelle non récurrente peut être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_HAS_TRANSACTIONS: {
    message: () =>
      'Une prévision portant des dépenses réelles ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_NOT_SPREADABLE: {
    message: (details) =>
      details?.reason
        ? `Budget line cannot be smoothed: ${details.reason}`
        : 'Only a one-off (Prévu) expense or saving line can be smoothed; recurring and income lines are not eligible.',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_ALREADY_SPREAD: {
    message: () =>
      'Budget line already belongs to a smoothed group and cannot be smoothed again.',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE: {
    message: (details) => {
      const months = (
        details?.months as { month: number; year: number }[] | undefined
      )?.map((m) => `${m.month}/${m.year}`);
      if (!months?.length) {
        return 'Cannot smooth across a month with no budget and no default template to create one.';
      }
      const plural = months.length > 1;
      return `Cannot smooth across ${months.join(', ')}: ${plural ? 'these months have' : 'this month has'} no budget and no default template to create one. Set a default template or deselect ${plural ? 'them' : 'it'}.`;
    },
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  BUDGET_LINE_SPREAD_RECALCULATION_FAILED: {
    message: () =>
      'The spread was created, but budget balances could not be refreshed. Reload without retrying the spread.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // PUL-292 — savings withdrawal (income on M + repayment saving on M+1)
  SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND: {
    message: (details) =>
      details?.groupId
        ? `Savings withdrawal group '${details.groupId}' not found`
        : 'Savings withdrawal group not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  SAVINGS_WITHDRAWAL_CONFLICT: {
    message: () =>
      'A savings withdrawal with this key already exists and cannot be replayed as a complete pair.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE: {
    message: (details) => {
      const month = details?.month;
      const year = details?.year;
      return month && year
        ? `Cannot plan the repayment on ${month}/${year}: this month has no budget and no default template to create one. Set a default template first.`
        : 'Cannot plan the repayment: the next month has no budget and no default template to create one. Set a default template first.';
    },
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_WITHDRAWAL_RECALCULATION_FAILED: {
    message: () =>
      'The savings withdrawal was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // User Errors
  USER_FETCH_FAILED: {
    message: () => 'Failed to fetch user',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_PROFILE_UPDATE_FAILED: {
    message: () => 'Failed to update user profile',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_SETTINGS_UPDATE_FAILED: {
    message: () => 'Failed to update user settings',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_ACCOUNT_DELETION_FAILED: {
    message: () => 'Failed to schedule account deletion',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_ACCOUNT_BLOCKED: {
    message: () => 'Account is scheduled for deletion',
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // Feedback Errors
  FEEDBACK_SUBMIT_FAILED: {
    message: () => 'Failed to submit feedback',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  FEEDBACK_STATUS_FAILED: {
    message: () => 'Failed to read feedback status',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Suggestion Errors
  SUGGESTION_DEMO_FORBIDDEN: {
    message: () => 'Demo accounts cannot send suggestions',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  SUGGESTION_DAILY_LIMIT: {
    message: () => 'Daily suggestion limit reached',
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  SUGGESTION_SUBMIT_FAILED: {
    message: () => 'Failed to submit suggestion',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Validation Errors
  VALIDATION_FAILED: {
    message: (details) =>
      details?.reason
        ? `Validation failed: ${details.reason}`
        : 'Validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ZOD_VALIDATION_FAILED: {
    message: () => 'Request validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Database Errors
  DATABASE_QUERY_FAILED: {
    message: (details) =>
      details?.operation
        ? `Database query failed during ${details.operation}`
        : 'Database query failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Business Rule Violations
  BUSINESS_RULE_VIOLATION: {
    message: (details) =>
      details?.rule
        ? `Business rule violation: ${details.rule}`
        : 'Operation violates business rules',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Concurrent Access Errors
  CONCURRENT_MODIFICATION: {
    message: (details) =>
      details?.resource
        ? `Resource '${details.resource}' was modified by another operation`
        : 'Resource was modified concurrently',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Currency Errors
  CURRENCY_RATE_FETCH_FAILED: {
    message: (details) =>
      details?.base && details?.target
        ? `Failed to fetch exchange rate for ${details.base}/${details.target}`
        : 'Failed to fetch currency exchange rate',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
}) satisfies { [K in keyof ClientCodes]: { code: ClientCodes[K] } };

import { HttpStatus } from '@nestjs/common';
import { API_ERROR_CODES, type ApiErrorCode } from 'pulpe-shared';

/**
 * Centralized error definitions with codes, messages, and HTTP status
 */
export interface ErrorDefinition {
  code: ApiErrorCode;
  message: (details?: Record<string, unknown>) => string;
  httpStatus: HttpStatus;
}

export const ERROR_DEFINITIONS = {
  // Generic Errors
  INTERNAL_SERVER_ERROR: {
    code: API_ERROR_CODES.INTERNAL_SERVER,
    message: () => 'Internal server error',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  REQUIRED_DATA_MISSING: {
    code: API_ERROR_CODES.REQUIRED_DATA_MISSING,
    message: (details?: Record<string, unknown>) =>
      details?.fields
        ? `Required data missing: ${(details.fields as string[]).join(', ')}`
        : 'Required data missing',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  INVALID_ID_FORMAT: {
    code: API_ERROR_CODES.INVALID_ID_FORMAT,
    message: (details?: Record<string, unknown>) =>
      details?.id ? `Invalid ID format: '${details.id}'` : 'Invalid ID format',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  UNKNOWN_EXCEPTION: {
    code: API_ERROR_CODES.UNKNOWN,
    message: () => 'An unknown error occurred',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Auth Errors
  AUTH_TOKEN_MISSING: {
    code: API_ERROR_CODES.AUTH_TOKEN_MISSING,
    message: () => 'Authentication token missing',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_TOKEN_INVALID: {
    code: API_ERROR_CODES.AUTH_TOKEN_INVALID,
    message: () => 'Invalid authentication token',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_UNAUTHORIZED: {
    code: API_ERROR_CODES.AUTH_UNAUTHORIZED,
    message: () => 'Unauthorized',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_SESSION_EXPIRED: {
    code: API_ERROR_CODES.AUTH_SESSION_EXPIRED,
    message: () => 'Session expired',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  AUTH_USER_FETCH_FAILED: {
    code: API_ERROR_CODES.AUTH_USER_FETCH_FAILED,
    message: () => 'Failed to fetch user information',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  AUTH_CLIENT_KEY_MISSING: {
    code: API_ERROR_CODES.AUTH_CLIENT_KEY_MISSING,
    message: () => 'Client encryption key missing',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  AUTH_CLIENT_KEY_INVALID: {
    code: API_ERROR_CODES.AUTH_CLIENT_KEY_INVALID,
    message: () => 'Client encryption key is invalid',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_NOT_CONFIGURED: {
    code: API_ERROR_CODES.RECOVERY_KEY_NOT_CONFIGURED,
    message: () => 'No recovery key configured for this account',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_INVALID: {
    code: API_ERROR_CODES.RECOVERY_KEY_INVALID,
    message: () => 'Invalid recovery key',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  RECOVERY_KEY_ALREADY_EXISTS: {
    code: API_ERROR_CODES.RECOVERY_KEY_ALREADY_EXISTS,
    message: () => 'A recovery key already exists for this account',
    httpStatus: HttpStatus.CONFLICT,
  },
  // MCP agent connector
  MCP_AUTHORIZATION_UNPROCESSABLE: {
    code: API_ERROR_CODES.MCP_AUTHORIZATION_UNPROCESSABLE,
    // Expired, consumed or unknown authorization id: one message, nothing leaks.
    message: () => 'Authorization request cannot be processed',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  MCP_CONNECTION_OPERATION_FAILED: {
    code: API_ERROR_CODES.MCP_CONNECTION_OPERATION_FAILED,
    // Reads, writes and revocations share it: the exact operation travels
    // in the log context, not in the code the caller sees.
    message: () => 'Agent connection operation failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  MCP_CONNECTION_NOT_FOUND: {
    code: API_ERROR_CODES.MCP_CONNECTION_NOT_FOUND,
    message: () => 'Agent connection not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ENCRYPTION_KEY_CHECK_FAILED: {
    code: API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED,
    message: () => 'Client key verification failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ENCRYPTION_DECRYPT_FAILED: {
    code: API_ERROR_CODES.ENCRYPTION_DECRYPT_FAILED,
    message: () => 'Unable to process encrypted data',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_SAME_KEY: {
    code: API_ERROR_CODES.ENCRYPTION_SAME_KEY,
    message: () => 'New client key must be different from the old one',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ENCRYPTION_REKEY_PARTIAL_FAILURE: {
    code: API_ERROR_CODES.ENCRYPTION_REKEY_PARTIAL_FAILURE,
    message: () => 'Re-encryption succeeded but recovery key wrapping failed.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_REKEY_FAILED: {
    code: API_ERROR_CODES.ENCRYPTION_REKEY_FAILED,
    message: () =>
      'Re-encryption failed. Data remains encrypted with the previous key.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ENCRYPTION_REPOSITORY_FAILURE: {
    code: API_ERROR_CODES.ENCRYPTION_REPOSITORY_FAILURE,
    message: () => 'Encryption key store unavailable',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Budget Errors
  BUDGET_NOT_FOUND: {
    code: API_ERROR_CODES.BUDGET_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Budget with ID '${details.id}' not found`
        : 'Budget not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  BUDGET_CREATE_FAILED: {
    code: API_ERROR_CODES.BUDGET_CREATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Failed to create budget: ${details.reason}`
        : 'Failed to create budget',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_UPDATE_FAILED: {
    code: API_ERROR_CODES.BUDGET_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update budget with ID '${details.id}'`
        : 'Failed to update budget',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_DELETE_FAILED: {
    code: API_ERROR_CODES.BUDGET_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete budget with ID '${details.id}'`
        : 'Failed to delete budget',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_FETCH_FAILED: {
    code: API_ERROR_CODES.BUDGET_FETCH_FAILED,
    message: () => 'Failed to fetch budgets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_ALREADY_EXISTS_FOR_MONTH: {
    code: API_ERROR_CODES.BUDGET_ALREADY_EXISTS,
    message: (details?: Record<string, unknown>) =>
      details?.month && details?.year
        ? `A budget already exists for month ${details.month}/${details.year}`
        : 'A budget already exists for this month',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_UNKNOWN_SPARSE_FIELDS: {
    code: API_ERROR_CODES.BUDGET_UNKNOWN_SPARSE_FIELDS,
    message: (details?: Record<string, unknown>) =>
      `Unknown sparse fields: ${details?.fields ?? 'unknown'}`,
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  BUDGET_GENERATE_FAILED: {
    code: API_ERROR_CODES.BUDGET_GENERATE_FAILED,
    message: () => 'Failed to generate budgets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TARGET_BUDGET_NOT_FOUND: {
    code: API_ERROR_CODES.TARGET_BUDGET_NOT_FOUND,
    // Clients (web/iOS) render their own localized "Crée d'abord le budget de
    // [mois+1]" from the error code; this message is for API consumers/logs.
    message: () => 'Le budget du mois suivant doit exister avant de reporter',
    httpStatus: HttpStatus.CONFLICT,
  },
  // Refusals are French: the MCP controller forwards messages under 500 to the agent.
  BUDGET_NOT_DELETABLE: {
    code: API_ERROR_CODES.BUDGET_NOT_DELETABLE,
    message: () => 'Seuls les mois à venir peuvent être supprimés',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_DELETION_LINKS_UNCONFIRMED: {
    code: API_ERROR_CODES.BUDGET_DELETION_LINKS_UNCONFIRMED,
    message: () =>
      "Ce mois est lié à d'autres mois ou à un objectif d'épargne : confirme la suppression de ces liens",
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_INVALID_MONTH_FORMAT: {
    code: API_ERROR_CODES.BUDGET_INVALID_MONTH,
    message: (details?: Record<string, unknown>) =>
      details?.value
        ? `Invalid month format '${details.value}'. Use YYYY-MM format`
        : 'Invalid month format. Use YYYY-MM format',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Template Errors
  TEMPLATE_NOT_FOUND: {
    code: API_ERROR_CODES.TEMPLATE_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Template with ID '${details.id}' not found`
        : 'Template not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TEMPLATE_CREATE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_CREATE_FAILED,
    message: () => 'Failed to create template',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_UPDATE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update template with ID '${details.id}'`
        : 'Failed to update template',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_DELETE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete template with ID '${details.id}'`
        : 'Failed to delete template',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_FETCH_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_FETCH_FAILED,
    message: () => 'Failed to fetch templates',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINES_CREATE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINES_CREATE_FAILED,
    message: () => 'Failed to create template lines',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINES_FETCH_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINES_FETCH_FAILED,
    message: () => 'Failed to fetch template lines',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINE_NOT_FOUND: {
    code: API_ERROR_CODES.TEMPLATE_LINE_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Template line with ID '${details.id}' not found`
        : 'Template line not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TEMPLATE_LINE_UPDATE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINE_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update template line with ID '${details.id}'`
        : 'Failed to update template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINE_DELETE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINE_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete template line with ID '${details.id}'`
        : 'Failed to delete template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_ACCESS_FORBIDDEN: {
    code: API_ERROR_CODES.TEMPLATE_ACCESS_FORBIDDEN,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Access forbidden to template with ID '${details.id}'`
        : 'Access forbidden to template',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  TEMPLATE_LINE_ACCESS_FORBIDDEN: {
    code: API_ERROR_CODES.TEMPLATE_LINE_ACCESS_FORBIDDEN,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Access forbidden to template line with ID '${details.id}'`
        : 'Access forbidden to template line',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  TEMPLATE_LINE_CREATE_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINE_CREATE_FAILED,
    message: () => 'Failed to create template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINE_FETCH_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINE_FETCH_FAILED,
    message: () => 'Failed to fetch template line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LIMIT_EXCEEDED: {
    code: API_ERROR_CODES.TEMPLATE_LIMIT_EXCEEDED,
    message: (details?: Record<string, unknown>) =>
      details?.limit
        ? `Template limit of ${details.limit} exceeded`
        : 'Template limit exceeded',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TEMPLATE_IN_USE: {
    code: API_ERROR_CODES.TEMPLATE_IN_USE,
    message: (details?: Record<string, unknown>) => {
      const base = details?.id
        ? `Template with ID '${details.id}' is in use and cannot be deleted`
        : 'Template is in use and cannot be deleted';
      return details?.months ? `${base}. Used by: ${details.months}` : base;
    },
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TEMPLATE_LINES_BULK_OPERATIONS_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINES_BULK_OPERATIONS_FAILED,
    message: () => 'Failed to perform bulk operations on template lines',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TEMPLATE_LINES_VALIDATION_FAILED: {
    code: API_ERROR_CODES.TEMPLATE_LINES_VALIDATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Template lines validation failed: ${details.reason}`
        : 'Template lines validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TEMPLATE_LINE_TEMPLATE_MISMATCH: {
    code: API_ERROR_CODES.TEMPLATE_LINE_TEMPLATE_MISMATCH,
    message: (details?: Record<string, unknown>) =>
      details?.lineId && details?.templateId
        ? `Template line '${details.lineId}' does not belong to template '${details.templateId}'`
        : 'Template line does not belong to the specified template',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Transaction Errors
  TRANSACTION_NOT_FOUND: {
    code: API_ERROR_CODES.TRANSACTION_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Transaction with ID '${details.id}' not found`
        : 'Transaction not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TRANSACTION_CREATE_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_CREATE_FAILED,
    message: () => 'Failed to create transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_UPDATE_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update transaction with ID '${details.id}'`
        : 'Failed to update transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_DELETE_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete transaction with ID '${details.id}'`
        : 'Failed to delete transaction',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_FETCH_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_FETCH_FAILED,
    message: () => 'Failed to fetch transactions',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_BUDGET_MISMATCH: {
    code: API_ERROR_CODES.TRANSACTION_BUDGET_MISMATCH,
    message: (details?: Record<string, unknown>) =>
      details?.transactionBudgetId && details?.providedBudgetId
        ? `Transaction budget ID '${details.transactionBudgetId}' does not match provided budget ID '${details.providedBudgetId}'`
        : 'Transaction budget does not match the provided budget ID',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_BUDGET_LINE_MISMATCH: {
    code: API_ERROR_CODES.TRANSACTION_BUDGET_LINE_MISMATCH,
    message: (details?: Record<string, unknown>) =>
      details?.budgetLineId && details?.budgetId
        ? `Budget line '${details.budgetLineId}' does not belong to budget '${details.budgetId}'`
        : 'Budget line does not belong to the specified budget',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_VALIDATION_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_VALIDATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Transaction validation failed: ${details.reason}`
        : 'Transaction validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_ALREADY_EXISTS: {
    code: API_ERROR_CODES.TRANSACTION_ALREADY_EXISTS,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Transaction with ID '${details.id}' already exists`
        : 'Transaction already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_ALREADY_CHECKED: {
    code: API_ERROR_CODES.TRANSACTION_ALREADY_CHECKED,
    message: () => 'Une transaction pointée ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_ALLOCATED: {
    code: API_ERROR_CODES.TRANSACTION_ALLOCATED,
    message: () =>
      'Une transaction allouée à une enveloppe ne peut pas être reportée seule',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_NOT_SPREADABLE: {
    code: API_ERROR_CODES.TRANSACTION_NOT_SPREADABLE,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Transaction cannot be smoothed: ${details.reason}`
        : 'Only a free (unallocated) expense or saving transaction can be smoothed; allocated transactions derive from their parent envelope.',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Transaction import (PUL-25)
  TRANSACTION_IMPORT_FILE_MISSING: {
    code: API_ERROR_CODES.TRANSACTION_IMPORT_FILE_MISSING,
    message: () => 'A bank export file is required in the "file" field',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  TRANSACTION_IMPORT_INVALID: {
    code: API_ERROR_CODES.TRANSACTION_IMPORT_INVALID,
    message: (details?: Record<string, unknown>) =>
      details?.errorCount
        ? `The bank export has ${details.errorCount} blocking error(s); nothing was imported`
        : details?.reason
          ? `An import decision no longer applies (${details.reason}); nothing was imported`
          : 'The bank export has blocking errors; nothing was imported',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  TRANSACTION_IMPORT_CONFLICT: {
    code: API_ERROR_CODES.TRANSACTION_IMPORT_CONFLICT,
    message: () =>
      'Some operations of this file were imported in the meantime; nothing was imported',
    httpStatus: HttpStatus.CONFLICT,
  },
  TRANSACTION_IMPORT_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_IMPORT_FAILED,
    message: () => 'Failed to import the bank export; nothing was imported',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TRANSACTION_IMPORT_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.TRANSACTION_IMPORT_RECALCULATION_FAILED,
    message: () =>
      'The operations were imported, but budget balances could not be refreshed. Reload without importing the file again.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Tag Errors (PUL-18)
  TAG_NOT_FOUND: {
    code: API_ERROR_CODES.TAG_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id ? `Tag with ID '${details.id}' not found` : 'Tag not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  TAG_CREATE_FAILED: {
    code: API_ERROR_CODES.TAG_CREATE_FAILED,
    message: () => 'Failed to create tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_UPDATE_FAILED: {
    code: API_ERROR_CODES.TAG_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update tag with ID '${details.id}'`
        : 'Failed to update tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_DELETE_FAILED: {
    code: API_ERROR_CODES.TAG_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete tag with ID '${details.id}'`
        : 'Failed to delete tag',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_FETCH_FAILED: {
    code: API_ERROR_CODES.TAG_FETCH_FAILED,
    message: () => 'Failed to fetch tags',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  TAG_ALREADY_EXISTS: {
    code: API_ERROR_CODES.TAG_ALREADY_EXISTS,
    message: (details?: Record<string, unknown>) =>
      details?.name
        ? `A tag named '${details.name}' already exists`
        : 'A tag with this name already exists',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Net worth Errors (PUL-366). The *_FAILED codes cover assets, categories and
  // snapshots alike: `details.entity` names which one in the message.
  ASSET_NOT_FOUND: {
    code: API_ERROR_CODES.ASSET_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Asset with ID '${details.id}' not found`
        : 'Asset not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ASSET_CATEGORY_NOT_FOUND: {
    code: API_ERROR_CODES.ASSET_CATEGORY_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Asset category with ID '${details.id}' not found`
        : 'Asset category not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  ASSET_CATEGORY_NOT_EMPTY: {
    code: API_ERROR_CODES.ASSET_CATEGORY_NOT_EMPTY,
    message: () =>
      'Asset category still holds assets; move or delete them first',
    httpStatus: HttpStatus.CONFLICT,
  },
  ASSET_CATEGORY_DUPLICATE: {
    code: API_ERROR_CODES.ASSET_CATEGORY_DUPLICATE,
    message: (details?: Record<string, unknown>) =>
      details?.name
        ? `An asset category named '${details.name}' already exists`
        : 'An asset category with this name already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  ASSET_VALUE_INVALID: {
    code: API_ERROR_CODES.ASSET_VALUE_INVALID,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Invalid asset value: ${details.reason}`
        : 'Invalid asset value',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ASSET_FUNDING_NEEDS_BUDGET: {
    code: API_ERROR_CODES.ASSET_FUNDING_NEEDS_BUDGET,
    message: () => 'Budget funding needs a budget for the current month',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  ASSET_FETCH_FAILED: {
    code: API_ERROR_CODES.ASSET_FETCH_FAILED,
    message: () => 'Failed to fetch assets',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_CREATE_FAILED: {
    code: API_ERROR_CODES.ASSET_CREATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      `Failed to create ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_UPDATE_FAILED: {
    code: API_ERROR_CODES.ASSET_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      `Failed to update ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  ASSET_DELETE_FAILED: {
    code: API_ERROR_CODES.ASSET_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      `Failed to delete ${details?.entity ?? 'asset'}`,
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Account reconciliation
  RECONCILIATION_BUDGET_NOT_FOUND: {
    code: API_ERROR_CODES.RECONCILIATION_BUDGET_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Budget with ID '${details.id}' not found`
        : 'Budget not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  RECONCILIATION_FETCH_FAILED: {
    code: API_ERROR_CODES.RECONCILIATION_FETCH_FAILED,
    message: () => 'Failed to fetch the reconciliation state',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  RECONCILIATION_UPDATE_FAILED: {
    code: API_ERROR_CODES.RECONCILIATION_UPDATE_FAILED,
    message: () => 'Failed to update the reconciliation state',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Budget Line Errors
  BUDGET_LINE_NOT_FOUND: {
    code: API_ERROR_CODES.BUDGET_LINE_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Budget line with ID '${details.id}' not found`
        : 'Budget line not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  BUDGET_LINE_CREATE_FAILED: {
    code: API_ERROR_CODES.BUDGET_LINE_CREATE_FAILED,
    message: () => 'Failed to create budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_UPDATE_FAILED: {
    code: API_ERROR_CODES.BUDGET_LINE_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update budget line with ID '${details.id}'`
        : 'Failed to update budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_DELETE_FAILED: {
    code: API_ERROR_CODES.BUDGET_LINE_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete budget line with ID '${details.id}'`
        : 'Failed to delete budget line',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_FETCH_FAILED: {
    code: API_ERROR_CODES.BUDGET_LINE_FETCH_FAILED,
    message: () => 'Failed to fetch budget lines',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Savings Goal Errors
  SAVINGS_GOAL_NOT_FOUND: {
    code: API_ERROR_CODES.SAVINGS_GOAL_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Savings goal with ID '${details.id}' not found`
        : 'Savings goal not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  SAVINGS_GOAL_CREATE_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_CREATE_FAILED,
    message: () => 'Failed to create savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED,
    message: () =>
      'The savings goal and its monthly baseline were saved, but budget balances could not be refreshed. Reload without recreating the goal.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_UPDATE_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update savings goal with ID '${details.id}'`
        : 'Failed to update savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_DELETE_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_DELETE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to delete savings goal with ID '${details.id}'`
        : 'Failed to delete savings goal',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_FETCH_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_FETCH_FAILED,
    message: () => 'Failed to fetch savings goals',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_LINE_OUTSIDE_HORIZON: {
    code: API_ERROR_CODES.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
    message: () => 'One or more savings periods fall after the goal deadline.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_DELETION_IMPACT_CHANGED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_DELETION_IMPACT_CHANGED,
    message: () =>
      'The deletion impact changed since it was previewed. Reload the preview.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_DELETION_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_DELETION_RECALCULATION_FAILED,
    message: () =>
      'The savings goal was deleted, but budget balances could not be refreshed. Reload without retrying the deletion.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal plan apply (PUL-12 — POST /savings-goals/:id/plan)
  SAVINGS_GOAL_PLAN_LINE_INVALID: {
    code: API_ERROR_CODES.SAVINGS_GOAL_PLAN_LINE_INVALID,
    message: () =>
      'One or more plan lines are no longer linked to this goal. Refresh and re-simulate.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE: {
    code: API_ERROR_CODES.SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE,
    message: () =>
      'One or more plan months cannot be created from the default template.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_PLAN_CONFLICT: {
    code: API_ERROR_CODES.SAVINGS_GOAL_PLAN_CONFLICT,
    message: () => 'The plan changed since you simulated it. Re-simulate.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_PLAN_APPLY_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_PLAN_APPLY_FAILED,
    message: () => 'Failed to apply the savings goal plan',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal generation stop (PUL-285 — POST /savings-goals/:id/generation-stop)
  SAVINGS_GOAL_GENERATION_STOP_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_GENERATION_STOP_FAILED,
    message: () => 'Failed to apply the generation stop decision',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED,
    message: () =>
      'The generation stop decision was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  SAVINGS_GOAL_GENERATION_STOP_CONFLICT: {
    code: API_ERROR_CODES.SAVINGS_GOAL_GENERATION_STOP_CONFLICT,
    message: () =>
      'The linked prévisions changed since you listed them. Refresh and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID: {
    code: API_ERROR_CODES.SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID,
    message: () =>
      'One or more prévisions are no longer linked to this goal. Refresh the list.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_RECONCILIATION_REQUIRED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_RECONCILIATION_REQUIRED,
    message: () =>
      'Advancing this deadline requires a freeze or remove decision for the linked prévisions.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_RECONCILIATION_CONFLICT: {
    code: API_ERROR_CODES.SAVINGS_GOAL_RECONCILIATION_CONFLICT,
    message: () =>
      'The linked prévisions changed since the reconciliation preview. Refresh and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_RECONCILIATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_RECONCILIATION_FAILED,
    message: () => 'Failed to reconcile the savings goal deadline',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // Savings goal withdrawals (PUL-329 — an income sourced from a goal)
  SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE: {
    code: API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
    // No amount in the message: it would leak a financial figure into logs and
    // error trackers. The client already knows what it asked for and reads the
    // available balance from the options endpoint.
    message: () =>
      'This savings goal does not hold enough to cover that amount.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_WITHDRAWAL_CONFLICT: {
    code: API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_CONFLICT,
    message: () =>
      'The savings goal balance changed while saving. Reload and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID: {
    code: API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Invalid savings goal withdrawal: ${details.reason}`
        : 'Invalid savings goal withdrawal',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED,
    message: () =>
      'The deadline reconciliation was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  BUDGET_LINE_BUDGET_MISMATCH: {
    code: API_ERROR_CODES.BUDGET_LINE_BUDGET_MISMATCH,
    message: (details?: Record<string, unknown>) =>
      details?.budgetLineId && details?.budgetId
        ? `Budget line '${details.budgetLineId}' does not belong to budget '${details.budgetId}'`
        : 'Budget line does not belong to the specified budget',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  BUDGET_LINE_WITH_TRANSACTIONS: {
    code: API_ERROR_CODES.BUDGET_LINE_WITH_TRANSACTIONS,
    message: (details?: Record<string, unknown>) =>
      details?.transactionCount
        ? `Cannot delete budget line with ${details.transactionCount} associated transaction(s)`
        : 'Cannot delete budget line with associated transactions',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_VALIDATION_FAILED: {
    code: API_ERROR_CODES.BUDGET_LINE_VALIDATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Budget line validation failed: ${details.reason}`
        : 'Budget line validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  BUDGET_LINE_ALREADY_EXISTS: {
    code: API_ERROR_CODES.BUDGET_LINE_ALREADY_EXISTS,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Budget line with ID '${details.id}' already exists`
        : 'Budget line already exists',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_ALREADY_CHECKED: {
    code: API_ERROR_CODES.BUDGET_LINE_ALREADY_CHECKED,
    message: () => 'Une prévision pointée ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_NOT_POSTPONABLE: {
    code: API_ERROR_CODES.BUDGET_LINE_NOT_POSTPONABLE,
    message: () =>
      'Seule une prévision ponctuelle non récurrente peut être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_HAS_TRANSACTIONS: {
    code: API_ERROR_CODES.BUDGET_LINE_HAS_TRANSACTIONS,
    message: () =>
      'Une prévision portant des dépenses réelles ne peut pas être reportée',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_NOT_SPREADABLE: {
    code: API_ERROR_CODES.BUDGET_LINE_NOT_SPREADABLE,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Budget line cannot be smoothed: ${details.reason}`
        : 'Only a one-off (Prévu) expense or saving line can be smoothed; recurring and income lines are not eligible.',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_ALREADY_SPREAD: {
    code: API_ERROR_CODES.BUDGET_LINE_ALREADY_SPREAD,
    message: () =>
      'Budget line already belongs to a smoothed group and cannot be smoothed again.',
    httpStatus: HttpStatus.CONFLICT,
  },
  BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE: {
    code: API_ERROR_CODES.BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE,
    message: (details?: Record<string, unknown>) => {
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
    code: API_ERROR_CODES.BUDGET_LINE_SPREAD_RECALCULATION_FAILED,
    message: () =>
      'The spread was created, but budget balances could not be refreshed. Reload without retrying the spread.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  // PUL-292 — savings withdrawal (income on M + repayment saving on M+1)
  SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND: {
    code: API_ERROR_CODES.SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.groupId
        ? `Savings withdrawal group '${details.groupId}' not found`
        : 'Savings withdrawal group not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  SAVINGS_WITHDRAWAL_CONFLICT: {
    code: API_ERROR_CODES.SAVINGS_WITHDRAWAL_CONFLICT,
    message: () =>
      'A savings withdrawal with this key already exists and cannot be replayed as a complete pair.',
    httpStatus: HttpStatus.CONFLICT,
  },
  SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE: {
    code: API_ERROR_CODES.SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE,
    message: (details?: Record<string, unknown>) => {
      const month = details?.month;
      const year = details?.year;
      return month && year
        ? `Cannot plan the repayment on ${month}/${year}: this month has no budget and no default template to create one. Set a default template first.`
        : 'Cannot plan the repayment: the next month has no budget and no default template to create one. Set a default template first.';
    },
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  SAVINGS_WITHDRAWAL_RECALCULATION_FAILED: {
    code: API_ERROR_CODES.SAVINGS_WITHDRAWAL_RECALCULATION_FAILED,
    message: () =>
      'The savings withdrawal was saved, but budget balances could not be refreshed. Reload without retrying.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // User Errors
  USER_NOT_FOUND: {
    code: API_ERROR_CODES.USER_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.id ? `User with ID '${details.id}' not found` : 'User not found',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  USER_UPDATE_FAILED: {
    code: API_ERROR_CODES.USER_UPDATE_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.id
        ? `Failed to update user with ID '${details.id}'`
        : 'Failed to update user',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_FETCH_FAILED: {
    code: API_ERROR_CODES.USER_FETCH_FAILED,
    message: () => 'Failed to fetch user',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_PROFILE_UPDATE_FAILED: {
    code: API_ERROR_CODES.USER_PROFILE_UPDATE_FAILED,
    message: () => 'Failed to update user profile',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_SETTINGS_UPDATE_FAILED: {
    code: API_ERROR_CODES.USER_SETTINGS_UPDATE_FAILED,
    message: () => 'Failed to update user settings',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_SETTINGS_FETCH_FAILED: {
    code: API_ERROR_CODES.USER_SETTINGS_FETCH_FAILED,
    message: () => 'Failed to fetch user settings',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_ACCOUNT_DELETION_FAILED: {
    code: API_ERROR_CODES.USER_ACCOUNT_DELETION_FAILED,
    message: () => 'Failed to schedule account deletion',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  USER_ACCOUNT_BLOCKED: {
    code: API_ERROR_CODES.USER_ACCOUNT_BLOCKED,
    message: () => 'Account is scheduled for deletion',
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // Feedback Errors
  FEEDBACK_SUBMIT_FAILED: {
    code: API_ERROR_CODES.FEEDBACK_SUBMIT_FAILED,
    message: () => 'Failed to submit feedback',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  FEEDBACK_STATUS_FAILED: {
    code: API_ERROR_CODES.FEEDBACK_STATUS_FAILED,
    message: () => 'Failed to read feedback status',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Suggestion Errors
  SUGGESTION_DEMO_FORBIDDEN: {
    code: API_ERROR_CODES.SUGGESTION_DEMO_FORBIDDEN,
    message: () => 'Demo accounts cannot send suggestions',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  SUGGESTION_DAILY_LIMIT: {
    code: API_ERROR_CODES.SUGGESTION_DAILY_LIMIT,
    message: () => 'Daily suggestion limit reached',
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  SUGGESTION_SUBMIT_FAILED: {
    code: API_ERROR_CODES.SUGGESTION_SUBMIT_FAILED,
    message: () => 'Failed to submit suggestion',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Validation Errors
  VALIDATION_FAILED: {
    code: API_ERROR_CODES.VALIDATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.reason
        ? `Validation failed: ${details.reason}`
        : 'Validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  VALIDATION_ZOD_FAILED: {
    code: API_ERROR_CODES.ZOD_VALIDATION_FAILED,
    message: () => 'Request validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Database Errors
  DATABASE_CONNECTION_FAILED: {
    code: API_ERROR_CODES.DATABASE_CONNECTION_FAILED,
    message: () => 'Database connection failed',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  DATABASE_QUERY_FAILED: {
    code: API_ERROR_CODES.DATABASE_QUERY_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.operation
        ? `Database query failed during ${details.operation}`
        : 'Database query failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  DATABASE_TRANSACTION_FAILED: {
    code: API_ERROR_CODES.DATABASE_TRANSACTION_FAILED,
    message: () => 'Database transaction failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Data Integrity Errors
  DATA_INTEGRITY_VIOLATION: {
    code: API_ERROR_CODES.DATA_INTEGRITY_VIOLATION,
    message: (details?: Record<string, unknown>) =>
      details?.constraint
        ? `Data integrity violation: ${details.constraint}`
        : 'Data integrity violation',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Resource State Errors
  RESOURCE_STATE_INVALID: {
    code: API_ERROR_CODES.RESOURCE_STATE_INVALID,
    message: (details?: Record<string, unknown>) =>
      details?.currentState && details?.expectedState
        ? `Resource is in state '${details.currentState}' but operation requires '${details.expectedState}'`
        : 'Resource is in invalid state for this operation',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Business Rule Violations
  BUSINESS_RULE_VIOLATION: {
    code: API_ERROR_CODES.BUSINESS_RULE_VIOLATION,
    message: (details?: Record<string, unknown>) =>
      details?.rule
        ? `Business rule violation: ${details.rule}`
        : 'Operation violates business rules',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Concurrent Access Errors
  CONCURRENT_MODIFICATION: {
    code: API_ERROR_CODES.CONCURRENT_MODIFICATION,
    message: (details?: Record<string, unknown>) =>
      details?.resource
        ? `Resource '${details.resource}' was modified by another operation`
        : 'Resource was modified concurrently',
    httpStatus: HttpStatus.CONFLICT,
  },

  // Missing Dependency Errors
  DEPENDENCY_NOT_FOUND: {
    code: API_ERROR_CODES.DEPENDENCY_NOT_FOUND,
    message: (details?: Record<string, unknown>) =>
      details?.dependency && details?.dependencyId
        ? `Required dependency '${details.dependency}' with ID '${details.dependencyId}' not found`
        : 'Required dependency not found',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // Rate Limiting (General)
  RATE_LIMIT_EXCEEDED: {
    code: API_ERROR_CODES.RATE_LIMIT_EXCEEDED,
    message: (details?: Record<string, unknown>) =>
      details?.operation && details?.limit
        ? `Rate limit exceeded for ${details.operation}: ${details.limit}`
        : 'Rate limit exceeded',
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },

  // Import/Export Errors
  IMPORT_VALIDATION_FAILED: {
    code: API_ERROR_CODES.IMPORT_VALIDATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.errors
        ? `Import validation failed: ${details.errors}`
        : 'Import data validation failed',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  EXPORT_GENERATION_FAILED: {
    code: API_ERROR_CODES.EXPORT_GENERATION_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.format
        ? `Failed to generate export in ${details.format} format`
        : 'Export generation failed',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // Currency Errors
  CURRENCY_RATE_FETCH_FAILED: {
    code: API_ERROR_CODES.CURRENCY_RATE_FETCH_FAILED,
    message: (details?: Record<string, unknown>) =>
      details?.base && details?.target
        ? `Failed to fetch exchange rate for ${details.base}/${details.target}`
        : 'Failed to fetch currency exchange rate',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },

  // Configuration Errors
  CONFIGURATION_INVALID: {
    code: API_ERROR_CODES.CONFIGURATION_INVALID,
    message: (details?: Record<string, unknown>) =>
      details?.setting
        ? `Invalid configuration for ${details.setting}`
        : 'Invalid configuration detected',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },

  // External Service Errors
  EXTERNAL_SERVICE_UNAVAILABLE: {
    code: API_ERROR_CODES.EXTERNAL_SERVICE_UNAVAILABLE,
    message: (details?: Record<string, unknown>) =>
      details?.service
        ? `External service '${details.service}' is unavailable`
        : 'External service unavailable',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
} as const satisfies Record<string, ErrorDefinition>;

// Type for error definition keys
export type ErrorDefinitionKey = keyof typeof ERROR_DEFINITIONS;

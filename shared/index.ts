// Export all schemas from schemas.ts
export {
  // Constants
  BUDGET_MIN_YEAR,
  BUDGET_MAX_YEAR,
  PAY_DAY_MIN,
  PAY_DAY_MAX,

  // Enums
  transactionRecurrenceSchema,
  transactionKindSchema,
  priorityLevelSchema,
  savingsGoalStatusSchema,

  // Budget schemas
  budgetSchema,
  budgetCreateSchema,
  budgetUpdateSchema,
  budgetGenerateSchema,
  budgetGenerateResponseSchema,
  onboardingTransactionSchema,

  // Transaction schemas
  transactionSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
  TRANSACTION_SEARCH_QUERY_MIN_LENGTH,
  TRANSACTION_SEARCH_QUERY_MAX_LENGTH,
  transactionSearchQuerySchema,
  transactionSearchResultSchema,
  transactionSearchResponseSchema,
  transactionExistsResponseSchema,

  // Budget template schemas
  budgetTemplateSchema,
  budgetTemplateCreateSchema,
  budgetTemplateCreateTransactionalSchema,
  budgetTemplateCreateFromOnboardingSchema,
  budgetTemplateUpdateSchema,

  // Template line schemas
  templateLineSchema,
  templateLineCreateSchema,
  templateLineCreateWithoutTemplateIdSchema,
  templateLineUpdateSchema,

  // Response schemas
  errorResponseSchema,
  deleteResponseSchema,
  budgetResponseSchema,
  budgetListResponseSchema,
  budgetExistsResponseSchema,
  budgetDeleteResponseSchema,
  budgetDeleteQuerySchema,
  budgetSummarySchema,
  budgetDetailsResponseSchema,
  separatedAccountMovementsSchema,
  earlierSeparatedMonthSchema,
  earlierSeparatedMovementsResponseSchema,
  budgetWithDetailsSchema,
  budgetExportResponseSchema,
  budgetFieldsEnum,
  VALID_SPARSE_FIELDS,
  listBudgetsQuerySchema,
  budgetSparseSchema,
  budgetSparseListResponseSchema,
  transactionResponseSchema,
  transactionListResponseSchema,
  transactionDeleteResponseSchema,
  transactionPostponeResponseSchema,
  budgetTemplateResponseSchema,
  budgetTemplateListResponseSchema,
  budgetTemplateDeleteResponseSchema,
  budgetTemplateCreateResponseSchema,
  budgetTemplateCreateTransactionalResponseSchema,
  templateUsageResponseSchema,
  templateLineResponseSchema,
  templateLineListResponseSchema,
  separatedTemplateLinesSchema,
  templateLinesResponseSchema,
  templateLineDeleteResponseSchema,
  templateLineUpdateWithIdSchema,
  templateLinesBulkOperationsSchema,
  templateLinesBulkOperationsResponseSchema,

  // Savings Goal schemas
  savingsGoalSchema,
  savingsGoalCreateSchema,
  savingsGoalUpdateSchema,
  savingsGoalResponseSchema,
  savingsGoalListResponseSchema,
  savingsGoalDeleteResponseSchema,
  savingsGoalPaceStatusSchema,
  savingsGoalProgressSchema,
  savingsGoalProgressResponseSchema,
  savingsGoalContributionSchema,
  savingsGoalContributionsResponseSchema,
  savingsGoalPlanMonthSchema,
  savingsGoalPlanApplySchema,
  savingsGoalPlanApplyResponseSchema,
  savingsGoalFutureLineSchema,
  savingsGoalFutureLinesQuerySchema,
  savingsGoalFutureLinesResponseSchema,
  savingsGoalReconciliationSchema,
  savingsGoalGenerationStopSchema,
  savingsGoalGenerationStopResponseSchema,
  savingsGoalDeletionRevisionEntrySchema,
  savingsGoalDeletionRevisionSchema,
  savingsGoalDeletionModeSchema,
  savingsGoalDeletionCommandSchema,
  savingsGoalDeletionTemplateLineSchema,
  savingsGoalDeletionBudgetLineSchema,
  savingsGoalDeletionBudgetSchema,
  savingsGoalDeletionImpactSchema,
  savingsGoalDeletionImpactResponseSchema,
  budgetDeletionImpactSchema,
  budgetDeletionImpactResponseSchema,
  savingsGoalWithdrawalOptionSchema,
  savingsGoalWithdrawalOptionsResponseSchema,
  savingsGoalWithdrawalSchema,
  savingsGoalPlannedWithdrawalSchema,
  savingsGoalPlanOnlyWithdrawalSchema,
  savingsGoalWithdrawalsResponseSchema,
  MAX_SAVINGS_GOAL_PLAN_PERIODS,
  MAX_PLAN_ADJUSTMENTS,

  // Tag schemas (PUL-18)
  MAX_TAGS_PER_TRANSACTION,
  tagSchema,
  tagCreateSchema,
  tagUpdateSchema,
  tagResponseSchema,
  tagListResponseSchema,
  tagHistoryMonthsSchema,
  tagHistoryQuerySchema,
  tagHistoryMonthSchema,
  tagHistorySchema,
  tagHistoryResponseSchema,
  tagDeleteResponseSchema,

  // Net worth (PUL-366)
  assetDirectionSchema,
  assetCategoryRecordSchema,
  assetCategorySchema,
  assetRecordSchema,
  assetSuggestionSchema,
  assetSchema,
  netWorthTotalsSchema,
  netWorthSchema,
  assetCreateSchema,
  assetUpdateSchema,
  assetSnapshotsCreateSchema,
  assetCategoryCreateSchema,
  assetCategoryUpdateSchema,
  netWorthResponseSchema,
  assetResponseSchema,
  assetDeleteResponseSchema,
  assetSnapshotsResponseSchema,
  assetCategoryResponseSchema,
  assetCategoryDeleteResponseSchema,
  assetBudgetImpactQuerySchema,
  assetBudgetImpactSchema,
  assetBudgetImpactResponseSchema,
  assetHistoryQuerySchema,
  assetHistoryEntrySchema,
  assetHistorySchema,
  assetHistoryResponseSchema,
  assetHistoryTransferSchema,
  assetTransferSchema,
  assetTransferCreateSchema,
  assetTransferUpdateSchema,
  assetTransferResponseSchema,

  // Account reconciliation
  reconciliationStateSchema,
  reconciliationContextSchema,
  reconciliationContextResponseSchema,
  updateReconciliationStateSchema,
  reconciliationStateResponseSchema,

  // Budget Line schemas
  budgetLineSchema,
  budgetLineCreateSchema,
  budgetLineUpdateSchema,
  budgetLineResponseSchema,
  budgetLineListResponseSchema,
  budgetLineDeleteResponseSchema,
  budgetLinePostponeResponseSchema,

  // Budget Line Spread schemas (PUL-17)
  budgetLineSpreadCreateSchema,
  budgetLineSpreadResponseSchema,
  spreadFromExistingPeriodSchema,
  budgetLineSpreadFromLineCreateSchema,
  transactionSpreadFromTxnCreateSchema,
  spreadOccurrenceSchema,
  spreadOccurrencesResponseSchema,

  // Savings withdrawal schemas (PUL-292)
  budgetLineSavingsWithdrawalCreateSchema,
  budgetLineSavingsWithdrawalResponseSchema,
  budgetLineSavingsWithdrawalDeleteQuerySchema,

  // Currency schemas
  supportedCurrencySchema,
  SUPPORTED_CURRENCIES,
  currencyRateQuerySchema,
  currencyRateResponseSchema,
  exchangeRateWire,
  exchangeRateWirePositive,

  // Locale schemas
  supportedLocaleSchema,
  SUPPORTED_LOCALES,

  // User schemas
  userProfileSchema,
  updateProfileSchema,
  userProfileResponseSchema,
  publicInfoResponseSchema,
  deleteAccountResponseSchema,
  payDayOfMonthSchema,
  updateUserSettingsSchema,
  userSettingsSchema,
  userSettingsResponseSchema,

  // Auth schemas
  userInfoSchema,
  authLoginSchema,
  authLoginResponseSchema,
  authValidationResponseSchema,
  authErrorResponseSchema,

  // Demo mode schemas
  demoSessionCreateSchema,
  demoSessionResponseSchema,
  demoCleanupResponseSchema,

  // Encryption schemas — requests
  encryptionValidateKeyRequestSchema,
  encryptionRecoverRequestSchema,
  encryptionVerifyRecoveryKeyRequestSchema,
  encryptionChangePinRequestSchema,
  // Encryption schemas — responses
  encryptionVaultStatusResponseSchema,
  encryptionSaltResponseSchema,
  encryptionSetupRecoveryResponseSchema,
  encryptionRecoverResponseSchema,
  encryptionChangePinResponseSchema,

  // App version (force update gate)
  appVersionResponseSchema,

  // What's new (iOS release notes feed)
  whatsNewEntrySchema,
  whatsNewResponseSchema,
  whatsNewQuerySchema,

  // Feedback
  feedbackRatingSchema,
  feedbackCreateSchema,
  feedbackStatusResponseSchema,

  // Suggestion
  suggestionCategorySchema,
  suggestionCreateSchema,
  // MCP agent connector
  mcpAccessModeSchema,
  mcpConsentDetailsResponseSchema,
  mcpConsentApproveRequestSchema,
  mcpConsentRedirectResponseSchema,
  mcpConnectionSchema,
  mcpConnectionListResponseSchema,
  mcpActivitySchema,
  mcpActivityQuerySchema,
  mcpActivityListResponseSchema,
} from './schemas.js';

// Export error codes
export { API_ERROR_CODES, type ApiErrorCode } from './src/error-codes.js';

// Export HTTP header constants
export { REQUEST_ID_HEADER } from './src/http-headers.js';

export { checkingPriority } from './src/checking-order.js';

// Export monetary comparison primitive
export { hasCents, moneyDifference } from './src/money.js';

// Export analytics contracts
export {
  ANALYTICS_PROPERTIES,
  ANALYTICS_EVENTS,
  FEATURE_FLAGS,
  type AnalyticsEventName,
} from './src/feature-flags.js';

// Export response schema factories
export {
  createSuccessResponse,
  createListResponse,
} from './src/api-response.js';

// Export calculators
export {
  BudgetFormulas,
  isOutflowKind,
  TIGHT_BUDGET_THRESHOLD_PERCENT,
  type Consumption,
  type EmotionState,
  type TemplateTotals,
} from './src/calculators/index.js';
export {
  spreadOccurrenceItems,
  spreadRealizedAmount,
  spreadTracker,
  type SpreadOccurrenceItem,
  type SpreadTracker,
} from './src/calculators/index.js';
export {
  calculateBalanceTrajectory,
  trendBalance,
  type BalanceTrajectory,
  type BalanceTrajectoryInput,
  type BalanceTrajectoryPoint,
} from './src/calculators/index.js';
export { splitTotalPreserving } from './src/calculators/index.js';
export {
  availableAfterNote,
  bankBalance,
  bankBreakdown,
  chosenUncheckedMovements,
  comparisonScreen,
  gapClosedByChecks,
  gapMatchingAccounts,
  isSalaryMaybeEarly,
  matchedBreakdown,
  parseAccountAmount,
  partlySpentBudgetLines,
  rankedPointingCandidates,
  reconciliationVerdict,
  summarizeAccounts,
  type AccountAmount,
  type AccountsSummary,
  type BankBreakdown,
  type ComparisonScreen,
  type MatchedBreakdown,
  type PartlySpentBudgetLine,
  type PointingSource,
  type RankedPointingCandidate,
  type ReconciliationVerdict,
  type SeparatedCandidates,
  type SeparatedDeduction,
} from './src/calculators/index.js';
export {
  PACE_TOLERANCE_PERCENT,
  MAX_ESTIMATED_HORIZON_MONTHS,
  calculatePaceStatus,
  computeSavingsGoalProgress,
  remainingPlannedWithdrawal,
  suggestedMonthlyContribution,
  type LinkedPlannedWithdrawal,
  type LinkedSavingLine,
  type LinkedSavingTransaction,
  type LinkedSavingWithdrawal,
  type SavingsGoalProgressInput,
  type SavingsGoalProgressResult,
  type SuggestedMonthlyContributionInput,
} from './src/calculators/index.js';
export {
  buildSavingsGoalTimeline,
  simulateSavingsPlan,
  redistributeRemainingEffort,
  allocateMonthAmountToLines,
  currentPlanMovement,
  isContributivePlanMonth,
  isOpenPlanMonth,
  type SavingsPlanMonthState,
  type SavingsPlanLine,
  type SavingsPlanTimelineMonth,
  type SavingsPlanAdjustment,
  type SavingsPlanSimulatedMonth,
  type SavingsPlanSimulationResult,
  type RedistributeRemainingEffortResult,
  type AllocatableLine,
} from './src/calculators/index.js';

export {
  accountChoices,
  accountsHeldOn,
  counterpartLabel,
  isAccountOffered,
  isCrossSideTransfer,
  keptCounterpart,
  keptTransferTo,
  movementSide,
  nameStartsWithVowel,
  offersBudgetFunding,
  offersTransfer,
  separatedAccountIds,
  splitBySide,
  transferToHint,
  type AccountChoices,
  type AccountListRequest,
  type AccountSide,
  type CounterpartLabel,
  type ReconcileListRequest,
  type SideAccount,
  type SideMovements,
  type StoredCounterpart,
  type TransferToHint,
} from './src/calculators/index.js';
export {
  countedCents,
  linkSign,
  retainedMoves,
  toCents,
  toUnits,
  transferCounts,
  transferredSince,
  transferSign,
  type AssetMovements,
  type CheckedReal,
  type FreeMovement,
  type MovementLine,
  type RetainedMove,
  type TransferMove,
} from './src/calculators/index.js';
export {
  movementEffect,
  templateLineEffect,
  transferEffect,
  type AccountEffect,
  type AvailableEffect,
  type EffectAccount,
  type EffectItem,
  type MovementEffect,
  type MovementEffectInput,
  type TransferItem,
} from './src/calculators/index.js';

// Export budget period utilities
export {
  getBudgetPeriodForDate,
  isInCurrentBudgetPeriod,
  compareBudgetPeriods,
  isPastBudgetPeriod,
  getBudgetPeriodDates,
  formatBudgetPeriod,
  periodIndex,
  periodFromIndex,
  parseIsoDateLocal,
  type BudgetPeriod,
  type BudgetPeriodDates,
} from './src/calculators/index.js';

// Export currency display metadata
export {
  CURRENCY_METADATA,
  type CurrencyMetadataEntry,
} from './src/currency.js';

// Export shared currency formatter factory
export { getCurrencyFormatter } from './src/currency-format.js';

// Export locale display metadata
export {
  DEFAULT_LOCALE,
  LOCALE_METADATA,
  type LocaleMetadataEntry,
} from './src/locale.js';

// Export bank-export import contract (PUL-25)
export {
  TRANSACTION_IMPORT_MAX_FILE_BYTES,
  TRANSACTION_IMPORT_MAX_OPERATIONS,
  TRANSACTION_IMPORT_ATTACHABLE_KINDS,
  transactionImportFormatSchema,
  transactionImportErrorCodeSchema,
  transactionImportErrorSchema,
  transactionImportOperationStatusSchema,
  transactionImportKindSchema,
  transactionImportOperationSchema,
  transactionImportPreviewSchema,
  transactionImportPreviewResponseSchema,
  transactionImportResultSchema,
  transactionImportResponseSchema,
  transactionImportRequestSchema,
  transactionImportMatchReasonSchema,
  transactionImportSuggestionSchema,
  transactionImportBudgetLineSchema,
  transactionImportDecisionSchema,
  transactionImportConfirmRequestSchema,
  canConfirmTransactionImport,
  type TransactionImportFormat,
  type TransactionImportErrorCode,
  type TransactionImportError,
  type TransactionImportOperationStatus,
  type TransactionImportOperation,
  type TransactionImportPreview,
  type TransactionImportPreviewResponse,
  type TransactionImportResult,
  type TransactionImportResponse,
  type TransactionImportRequest,
  type TransactionImportMatchReason,
  type TransactionImportSuggestion,
  type TransactionImportBudgetLine,
  type TransactionImportDecision,
  type TransactionImportConfirmRequest,
} from './schemas.js';

// Export all types from types.ts
export type {
  // Enum Types
  TransactionRecurrence,
  TransactionKind,
  PriorityLevel,
  SavingsGoalStatus,

  // Budget types
  Budget,
  BudgetCreate,
  BudgetUpdate,
  BudgetGenerate,
  BudgetGenerateResponse,

  // Transaction types
  Transaction,
  TransactionCreate,
  TransactionUpdate,
  SearchItemType,
  TransactionSearchQuery,
  TransactionSearchResult,
  TransactionSearchResponse,
  TransactionExistsResponse,

  // Budget template types
  BudgetTemplate,
  BudgetTemplateCreate,
  BudgetTemplateCreateTransactional,
  BudgetTemplateCreateFromOnboarding,
  BudgetTemplateUpdate,

  // Template line types
  TemplateLine,
  TemplateLineCreateWithoutTemplateId,
  TemplateLineUpdate,

  // Response types
  ErrorResponse,
  DeleteResponse,
  BudgetResponse,
  BudgetListResponse,
  BudgetDeleteResponse,
  BudgetDeleteQuery,
  BudgetSummary,
  BudgetDetailsResponse,
  SeparatedAccountMovements,
  EarlierSeparatedMonth,
  EarlierSeparatedMovementsResponse,
  BudgetWithDetails,
  BudgetExportResponse,
  BudgetField,
  ListBudgetsQuery,
  BudgetSparse,
  BudgetSparseListResponse,
  TransactionCreateResponse,
  TransactionUpdateResponse,
  TransactionFindOneResponse,
  TransactionListResponse,
  TransactionDeleteResponse,
  TransactionPostponeResponse,
  BudgetTemplateResponse,
  BudgetTemplateListResponse,
  BudgetTemplateDeleteResponse,
  BudgetTemplateCreateResponse,
  BudgetTemplateCreateTransactionalResponse,
  TemplateUsageResponse,
  TemplateLineResponse,
  TemplateLineListResponse,
  SeparatedTemplateLines,
  TemplateLinesResponse,
  TemplateLineDeleteResponse,
  TemplateLineUpdateWithId,
  TemplateLinesBulkOperations,
  TemplateLinesBulkOperationsResponse,
  TemplateLinesPropagationSummary,
  TransactionResponse,

  // Savings Goal types
  SavingsGoal,
  SavingsGoalCreate,
  SavingsGoalUpdate,
  SavingsGoalResponse,
  SavingsGoalListResponse,
  SavingsGoalDeleteResponse,
  SavingsGoalPaceStatus,
  SavingsGoalProgress,
  SavingsGoalProgressResponse,
  SavingsGoalContribution,
  SavingsGoalContributionsResponse,
  SavingsGoalPlanMonth,
  SavingsGoalPlanApply,
  SavingsGoalPlanApplyResponse,
  SavingsGoalFutureLine,
  SavingsGoalFutureLinesQuery,
  SavingsGoalFutureLinesResponse,
  SavingsGoalReconciliation,
  SavingsGoalGenerationStop,
  SavingsGoalGenerationStopResponse,
  SavingsGoalDeletionRevisionEntry,
  SavingsGoalDeletionRevision,
  SavingsGoalDeletionMode,
  SavingsGoalDeletionCommand,
  SavingsGoalDeletionTemplateLine,
  SavingsGoalDeletionBudgetLine,
  SavingsGoalDeletionBudget,
  SavingsGoalDeletionImpact,
  SavingsGoalDeletionImpactResponse,
  BudgetDeletionImpact,
  BudgetDeletionImpactResponse,
  SavingsGoalWithdrawalOption,
  SavingsGoalWithdrawalOptionsResponse,
  SavingsGoalWithdrawal,
  SavingsGoalPlannedWithdrawal,
  SavingsGoalPlanOnlyWithdrawal,
  SavingsGoalWithdrawalsResponse,

  // Tag types (PUL-18)
  Tag,
  TagCreate,
  TagUpdate,
  TagResponse,
  TagListResponse,
  TagHistoryMonths,
  TagHistoryQuery,
  TagHistoryMonth,
  TagHistory,
  TagHistoryResponse,
  TagDeleteResponse,

  // Net worth types (PUL-366)
  AssetDirection,
  AssetCategoryRecord,
  AssetCategory,
  AssetRecord,
  AssetSuggestion,
  Asset,
  NetWorthTotals,
  NetWorth,
  AssetCreate,
  AssetUpdate,
  AssetSnapshotsCreate,
  AssetCategoryCreate,
  AssetCategoryUpdate,
  NetWorthResponse,
  AssetResponse,
  AssetDeleteResponse,
  AssetSnapshotsResponse,
  AssetCategoryResponse,
  AssetCategoryDeleteResponse,
  AssetBudgetImpact,
  AssetBudgetImpactQuery,
  AssetBudgetImpactResponse,
  AssetHistoryQuery,
  AssetHistoryEntry,
  AssetHistory,
  AssetHistoryResponse,
  AssetHistoryTransfer,
  AssetTransfer,
  AssetTransferCreate,
  AssetTransferUpdate,
  AssetTransferResponse,

  // Account reconciliation types
  ReconciliationState,
  ReconciliationContext,
  ReconciliationContextResponse,
  UpdateReconciliationState,
  ReconciliationStateResponse,

  // Budget Line types
  BudgetLine,
  BudgetLineCreate,
  BudgetLineUpdate,
  BudgetLineResponse,
  BudgetLineListResponse,
  BudgetLineDeleteResponse,
  BudgetLinePostponeResponse,

  // Budget Line Spread types (PUL-17)
  BudgetLineSpreadCreate,
  BudgetLineSpreadResponse,
  SpreadFromExistingPeriod,
  BudgetLineSpreadFromLineCreate,
  TransactionSpreadFromTxnCreate,
  SpreadOccurrence,
  SpreadOccurrencesResponse,

  // Savings withdrawal types (PUL-292)
  BudgetLineSavingsWithdrawalCreate,
  BudgetLineSavingsWithdrawalResponse,
  BudgetLineSavingsWithdrawalDeleteQuery,

  // Currency types
  SupportedCurrency,
  CurrencyRateQuery,
  CurrencyRateResponse,

  // Locale types
  SupportedLocale,

  // User types
  UserProfile,
  UpdateProfile,
  UserProfileResponse,
  PublicInfoResponse,
  DeleteAccountResponse,
  PayDayOfMonth,
  UpdateUserSettings,
  UserSettings,
  UserSettingsResponse,

  // Auth types
  UserInfo,
  AuthLogin,
  AuthLoginResponse,
  AuthValidationResponse,
  AuthErrorResponse,

  // Demo mode types
  DemoSessionCreate,
  DemoSessionResponse,

  // Encryption types — requests
  EncryptionValidateKeyRequest,
  EncryptionRecoverRequest,
  EncryptionVerifyRecoveryKeyRequest,
  EncryptionChangePinRequest,
  // Encryption types — responses
  EncryptionVaultStatusResponse,
  EncryptionSaltResponse,
  EncryptionSetupRecoveryResponse,
  EncryptionRecoverResponse,
  EncryptionChangePinResponse,

  // App version
  AppVersionResponse,

  // What's new
  WhatsNewEntry,
  WhatsNewResponse,
  WhatsNewQuery,

  // Feedback
  FeedbackCreate,
  FeedbackStatusResponse,

  // Suggestion
  SuggestionCategory,
  SuggestionCreate,
  McpAccessMode,
  McpConsentDetailsResponse,
  McpConsentApproveRequest,
  McpConsentRedirectResponse,
  McpConnection,
  McpConnectionListResponse,
  McpActivity,
  McpActivityQuery,
  McpActivityListResponse,
} from './schemas.js';

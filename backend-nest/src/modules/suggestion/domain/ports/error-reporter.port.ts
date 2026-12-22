export const ERROR_REPORTER = Symbol('ERROR_REPORTER');

export interface ErrorReportContext {
  operation: string;
  suggestionId: string;
}

export interface ErrorReporterPort {
  /** Never throws: reporting must not turn a saved message into a failed request. */
  captureException(error: unknown, context: ErrorReportContext): Promise<void>;
}

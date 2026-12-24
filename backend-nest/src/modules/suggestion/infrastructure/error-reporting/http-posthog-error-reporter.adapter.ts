import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { ErrorReportContext } from '../../domain/suggestion.entity';

const POSTHOG_TIMEOUT_MS = 5000;
const DEFAULT_INGESTION_HOST = 'https://eu.i.posthog.com';

// `POSTHOG_HOST` names the app host (`eu.posthog.com`) used by the private
// API; events go to the matching ingestion host (`eu.i.posthog.com`).
const toIngestionHost = (host: string): string =>
  host.replace(/^https:\/\/(eu|us)\.posthog\.com$/, 'https://$1.i.posthog.com');

/**
 * Sends a `$exception` event to PostHog error tracking through the capture
 * API. Needs the public project token (`phc_...`), not the personal key used
 * for person deletion; without it the adapter is disabled.
 * Docs: https://posthog.com/docs/api/capture and
 * https://posthog.com/docs/error-tracking/installation/manual
 */
@Injectable()
export class HttpPostHogErrorReporterAdapter {
  readonly #config: { projectToken: string; captureUrl: string } | null;

  constructor(
    @InjectPinoLogger(HttpPostHogErrorReporterAdapter.name)
    private readonly logger: InfoLogger,
    configService: ConfigService,
  ) {
    const projectToken = configService.get<string>('POSTHOG_PROJECT_TOKEN');
    const host = toIngestionHost(
      configService.get<string>('POSTHOG_HOST') ?? DEFAULT_INGESTION_HOST,
    );
    this.#config = projectToken
      ? { projectToken, captureUrl: `${host}/i/v0/e/` }
      : null;
  }

  /** Never throws: reporting must not turn a saved message into a failed request. */
  async captureException(
    error: unknown,
    context: ErrorReportContext,
  ): Promise<void> {
    if (!this.#config) return;

    const { name, message } =
      error instanceof Error
        ? error
        : { name: 'Error', message: String(error) };
    try {
      const response = await fetch(this.#config.captureUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: this.#config.projectToken,
          event: '$exception',
          properties: {
            // A backend failure belongs to no user: no person profile.
            distinct_id: 'pulpe-backend',
            $process_person_profile: false,
            $exception_list: [
              {
                type: name,
                value: message,
                mechanism: { handled: true, synthetic: false },
              },
            ],
            operation: context.operation,
            suggestion_id: context.suggestionId,
          },
        }),
        signal: AbortSignal.timeout(POSTHOG_TIMEOUT_MS),
      });
      if (!response.ok) {
        this.logger.warn(
          { ...context, statusCode: response.status },
          'PostHog rejected the exception event',
        );
      }
    } catch (captureError) {
      this.logger.warn(
        { ...context, err: captureError },
        'PostHog exception event not sent',
      );
    }
  }
}

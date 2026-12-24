import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SEMVER_PATTERN, compareSemver } from '@common/utils/semver-compare';

const APP_STORE_LOOKUP_URL = 'https://itunes.apple.com/lookup';
// Apple answers the country-less lookup from a staler cache: on 2026-08-23 it still
// returned 1.4.1, three days after 1.4.2 went live and reached every `&country=`
// storefront, US included. Any storefront lifts the lag; `ch` is where Pulpe ships.
const APP_STORE_LOOKUP_STOREFRONT = 'ch';
const APP_STORE_ID_PATTERN = /id(\d+)/;
const APP_STORE_LOOKUP_SCHEMA = z.object({
  results: z
    .array(z.object({ version: z.string().regex(SEMVER_PATTERN) }))
    .nonempty(),
});
const LOOKUP_TIMEOUT_MS = 3_000;
const FRESH_TTL_MS = 6 * 60 * 60 * 1000;
const RETRY_TTL_MS = 15 * 60 * 1000;
const NEVER_REFRESH_AGAIN = Number.POSITIVE_INFINITY;

export interface IosVersionGate {
  minVersion: string;
  latestVersion: string;
}

/**
 * Publishes the iOS half of the force-update gate served by
 * `GET /api/v1/app/version`.
 *
 * `latestVersion` follows what Apple actually distributes: the App Store
 * lookup runs once at bootstrap and then lazily (first request after the TTL
 * triggers a background refresh, no request ever waits on Apple) and the
 * result is capped below by `LATEST_IOS_VERSION`, which stays as an offline
 * fallback and manual override. A release therefore needs no Railway variable
 * update once Apple approves the build.
 *
 * `minVersion` is clamped to `latestVersion`: the gate can never force users
 * onto a binary the App Store does not serve yet, so `MIN_IOS_VERSION` can be
 * set ahead of the rollout and activates on its own once the version is live.
 */
@Injectable()
export class IosVersionGateService implements OnApplicationBootstrap {
  #publishedVersion: string | null = null;
  #refreshAfter = 0;
  #isRefreshing = false;
  #warnedClamp: string | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectPinoLogger(IosVersionGateService.name)
    private readonly logger: InfoLogger,
  ) {}

  onApplicationBootstrap(): void {
    this.#refreshWhenStale();
  }

  resolve(): IosVersionGate {
    this.#refreshWhenStale();

    const configuredMin = this.configService.get<string>('MIN_IOS_VERSION')!;
    const latestVersion = this.#resolveLatestVersion();

    if (compareSemver(configuredMin, latestVersion) <= 0) {
      return { minVersion: configuredMin, latestVersion };
    }

    this.#warnUnreachableFloor(configuredMin, latestVersion);
    return { minVersion: latestVersion, latestVersion };
  }

  #resolveLatestVersion(): string {
    const configured = this.configService.get<string>('LATEST_IOS_VERSION')!;
    if (!this.#publishedVersion) {
      return configured;
    }
    return compareSemver(this.#publishedVersion, configured) <= 0
      ? configured
      : this.#publishedVersion;
  }

  #refreshWhenStale(): void {
    if (this.#isRefreshing || Date.now() < this.#refreshAfter) {
      return;
    }
    this.#isRefreshing = true;
    void this.#refreshPublishedVersion().finally(() => {
      this.#isRefreshing = false;
    });
  }

  async #refreshPublishedVersion(): Promise<void> {
    const appStoreId = this.#resolveAppStoreId();
    if (!appStoreId) {
      this.#refreshAfter = NEVER_REFRESH_AGAIN;
      this.logger.warn(
        { operation: 'refreshPublishedVersion' },
        'IOS_STORE_URL carries no App Store identifier, serving the configured LATEST_IOS_VERSION',
      );
      return;
    }

    try {
      const version = await this.#fetchPublishedVersion(appStoreId);
      const hasChanged = version !== this.#publishedVersion;
      this.#publishedVersion = version;
      this.#refreshAfter = Date.now() + FRESH_TTL_MS;
      if (hasChanged) {
        this.logger.info(
          {
            operation: 'refreshPublishedVersion',
            appStoreVersion: version,
            servedVersion: this.#resolveLatestVersion(),
          },
          'App Store version resolved',
        );
      }
    } catch (error) {
      this.#refreshAfter = Date.now() + RETRY_TTL_MS;
      this.logger.warn(
        {
          operation: 'refreshPublishedVersion',
          err: error instanceof Error ? error : undefined,
        },
        'App Store lookup failed, serving the configured LATEST_IOS_VERSION',
      );
    }
  }

  #resolveAppStoreId(): string | undefined {
    const storeUrl = this.configService.get<string>('IOS_STORE_URL') ?? '';
    return APP_STORE_ID_PATTERN.exec(storeUrl)?.[1];
  }

  async #fetchPublishedVersion(appStoreId: string): Promise<string> {
    const response = await fetch(
      `${APP_STORE_LOOKUP_URL}?id=${appStoreId}&country=${APP_STORE_LOOKUP_STOREFRONT}`,
      {
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      throw new Error(`App Store lookup returned HTTP ${response.status}`);
    }

    const payload = APP_STORE_LOOKUP_SCHEMA.parse(await response.json());
    return payload.results[0].version;
  }

  #warnUnreachableFloor(minVersion: string, latestVersion: string): void {
    const clamp = `${minVersion}>${latestVersion}`;
    if (this.#warnedClamp === clamp) {
      return;
    }
    this.#warnedClamp = clamp;
    this.logger.warn(
      { operation: 'resolve', minVersion, latestVersion },
      'MIN_IOS_VERSION is above the version available on the App Store, serving the available one as the floor',
    );
  }
}

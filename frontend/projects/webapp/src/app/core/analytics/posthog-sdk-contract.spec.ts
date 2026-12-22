import { afterEach, describe, expect, it } from 'vitest';
import {
  PostHog,
  type CaptureResult,
} from 'posthog-js/dist/module.full.no-external';
import {
  POSTHOG_PRIVACY_CONFIG,
  REPLAY_MASKED_ATTRIBUTES,
} from './posthog-privacy-config';
import { sanitizeEventPayload } from './posthog-sanitizer';

const SAFE_PRODUCT_TEXT = 'Open budget details';
const PRIVATE_SENTINEL = 'PRIVATE_FINANCIAL_TEXT_938475';
const REQUEST_ID = '7ba2f8b6-9c66-49b7-aa13-f9d62980a002';
const POSTHOG_TOKEN = 'phc_sdk_contract_test';
const testWindow = window as Window & {
  __PosthogExtensions__?: {
    loadExternalDependency?: (
      posthog: unknown,
      kind: string,
      callback: () => void,
    ) => void;
  };
  _POSTHOG_REMOTE_CONFIG?: Record<
    string,
    {
      config: {
        hasFeatureFlags: boolean;
        sessionRecording: { sampleRate: string };
        logs?: { captureConsoleLogs: boolean };
      };
      siteApps: never[];
    }
  >;
};

/** Emulates array.js remote config so the real SDK starts without I/O. */
function emulateRemoteConfig(settings: {
  logs?: { captureConsoleLogs: boolean };
}): void {
  testWindow._POSTHOG_REMOTE_CONFIG = {
    [POSTHOG_TOKEN]: {
      config: {
        hasFeatureFlags: false,
        sessionRecording: { sampleRate: '1' },
        ...settings,
      },
      siteApps: [],
    },
  };
}

describe('PostHog SDK replay contract', () => {
  let posthog: PostHog | undefined;
  let fixture: HTMLElement | undefined;

  afterEach(() => {
    posthog?.stopSessionRecording();
    posthog?.reset(true);
    fixture?.remove();
    Reflect.deleteProperty(testWindow, '_POSTHOG_REMOTE_CONFIG');
  });

  it('keeps a real rrweb snapshot usable without leaking masked content', () => {
    const rawSnapshots: string[] = [];
    const sanitizedSnapshots: CaptureResult[] = [];
    const sanitizedExceptions: CaptureResult[] = [];

    fixture = document.createElement('section');
    const text = document.createElement('p');
    const input = document.createElement('input');
    const blocked = document.createElement('strong');
    text.textContent = SAFE_PRODUCT_TEXT;
    input.value = PRIVATE_SENTINEL;
    blocked.className = 'ph-no-capture';
    blocked.textContent = PRIVATE_SENTINEL;
    fixture.append(text, input, blocked);
    document.body.append(fixture);

    emulateRemoteConfig({});

    posthog = new PostHog();
    posthog.init(POSTHOG_TOKEN, {
      api_host: 'https://posthog.invalid',
      persistence: 'memory',
      capture_pageview: false,
      capture_pageleave: false,
      autocapture: false,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      disable_surveys: true,
      disable_product_tours: true,
      disable_conversations: true,
      strict_script_versioning: true,
      session_recording: {
        ...POSTHOG_PRIVACY_CONFIG.session_recording,
        // Expose rrweb output to the assertions; production uses SDK compression.
        compress_events: false,
      },
      before_send: [
        (event) => {
          if (event?.event === '$snapshot') {
            rawSnapshots.push(JSON.stringify(event));
          }
          return event;
        },
        sanitizeEventPayload,
        (event) => {
          if (event?.event === '$snapshot') {
            sanitizedSnapshots.push(event);
          } else if (event?.event === '$exception') {
            sanitizedExceptions.push(event);
          }
          return null;
        },
      ],
    });

    posthog.startSessionRecording(true);
    text.textContent = `${SAFE_PRODUCT_TEXT} updated`;
    posthog.captureException(new Error(PRIVATE_SENTINEL), {
      request_id: REQUEST_ID,
      httpStatus: 500,
      backendErrorCode: 'BUDGET_LOAD_FAILED',
      planned_amount: 42_000,
    });
    expect(posthog.sessionRecordingStarted()).toBe(true);
    posthog.stopSessionRecording();

    expect(rawSnapshots.length).toBeGreaterThan(0);
    expect(sanitizedSnapshots.length).toBeGreaterThan(0);
    const sanitizedFullSnapshot = sanitizedSnapshots.find((snapshot) => {
      const replay = snapshot.properties?.['$snapshot_data'];
      return (
        Array.isArray(replay) &&
        replay.some(
          (event: unknown) =>
            typeof event === 'object' &&
            event !== null &&
            (event as Record<string, unknown>)['type'] === 2,
        )
      );
    });
    const rawFullSnapshot = rawSnapshots.find((serializedSnapshot) => {
      const snapshot = JSON.parse(serializedSnapshot) as CaptureResult;
      const replay = snapshot.properties?.['$snapshot_data'];
      return (
        Array.isArray(replay) &&
        replay.some(
          (event: unknown) =>
            typeof event === 'object' &&
            event !== null &&
            (event as Record<string, unknown>)['type'] === 2,
        )
      );
    });

    expect(sanitizedFullSnapshot).toBeDefined();
    expect(rawFullSnapshot).toBeDefined();
    expect(JSON.stringify(sanitizedFullSnapshot)).toBe(rawFullSnapshot);
    const replayEvents = (JSON.parse(rawFullSnapshot!) as CaptureResult)
      .properties?.['$snapshot_data'] as Record<string, unknown>[];
    const fullSnapshot = replayEvents.find((event) => event['type'] === 2);
    const nodes = [
      (fullSnapshot?.['data'] as Record<string, unknown>)?.['node'],
    ];
    let blockedNode: Record<string, unknown> | undefined;
    while (nodes.length > 0 && !blockedNode) {
      const node = nodes.pop();
      if (typeof node !== 'object' || node === null) continue;
      const record = node as Record<string, unknown>;
      const attributes = record['attributes'] as
        | Record<string, unknown>
        | undefined;
      if (attributes?.['class'] === 'ph-no-capture') blockedNode = record;
      if (Array.isArray(record['childNodes']))
        nodes.push(...record['childNodes']);
    }

    expect(blockedNode?.['childNodes']).toEqual([]);
    expect(rawSnapshots.join()).toContain(SAFE_PRODUCT_TEXT);
    expect(rawSnapshots.join()).not.toContain(PRIVATE_SENTINEL);
    expect(JSON.stringify(sanitizedSnapshots)).not.toContain(PRIVATE_SENTINEL);

    expect(sanitizedExceptions).toHaveLength(1);
    const exception = sanitizedExceptions[0];
    const snapshotSessionId =
      sanitizedFullSnapshot?.properties?.['$session_id'];
    expect(snapshotSessionId).toEqual(expect.any(String));
    expect(exception.properties).toMatchObject({
      $session_id: snapshotSessionId,
      request_id: REQUEST_ID,
      httpStatus: 500,
      backendErrorCode: 'BUDGET_LOAD_FAILED',
    });
    expect(exception.properties).not.toHaveProperty('planned_amount');
    expect(JSON.stringify(exception)).not.toContain(PRIVATE_SENTINEL);
  });

  it('should keep private attributes and copied text out of a real recording', async () => {
    const snapshots: string[] = [];
    const describedBy = document.createElement('div');
    describedBy.className = 'cdk-describedby-message-container';
    const liveAnnouncer = document.createElement('div');
    liveAnnouncer.className = 'cdk-live-announcer-element';
    const copies = [
      describedBy,
      liveAnnouncer,
      document.createElement('mat-tooltip-component'),
    ];
    for (const copy of copies) copy.textContent = PRIVATE_SENTINEL;
    const initialTitle = document.title;
    document.title = PRIVATE_SENTINEL;
    fixture = document.createElement('section');
    const label = document.createElement('p');
    label.textContent = SAFE_PRODUCT_TEXT;
    label.className = 'text-body-small';
    for (const name of REPLAY_MASKED_ATTRIBUTES) {
      label.setAttribute(name, PRIVATE_SENTINEL);
    }
    fixture.append(label, ...copies);
    document.body.append(fixture);
    emulateRemoteConfig({});

    posthog = new PostHog();
    posthog.init(POSTHOG_TOKEN, {
      api_host: 'https://posthog.invalid',
      persistence: 'memory',
      capture_pageview: false,
      autocapture: false,
      ...POSTHOG_PRIVACY_CONFIG,
      session_recording: {
        ...POSTHOG_PRIVACY_CONFIG.session_recording,
        compress_events: false,
      },
      before_send: (event) => {
        if (event?.event === '$snapshot') snapshots.push(JSON.stringify(event));
        return null;
      },
    });
    posthog.startSessionRecording(true);
    for (const name of REPLAY_MASKED_ATTRIBUTES) {
      label.setAttribute(name, `${PRIVATE_SENTINEL} updated`);
    }
    for (const copy of copies) copy.textContent = `${PRIVATE_SENTINEL} updated`;
    label.className = 'text-body-large';
    // The recorder reads DOM changes in a MutationObserver callback.
    await new Promise((done) => setTimeout(done));
    posthog.stopSessionRecording();
    document.title = initialTitle;

    expect(snapshots.join()).toContain(SAFE_PRODUCT_TEXT);
    expect(snapshots.join()).toContain('text-body-small');
    expect(snapshots.join()).toContain('text-body-large');
    expect(snapshots.join()).not.toContain(PRIVATE_SENTINEL);
  });

  it('should keep the name of a chosen file out of a real recording only when its field is masked', () => {
    const snapshots: string[] = [];
    fixture = document.createElement('section');
    const chooseFile = (path: string, className: string) => {
      const field = document.createElement('input');
      field.type = 'file';
      field.className = className;
      fixture?.append(field);
      return () => {
        Object.defineProperty(field, 'value', { value: path });
        field.dispatchEvent(new Event('change', { bubbles: true }));
      };
    };
    const choices = [
      chooseFile('C:\\fakepath\\unmasked-field.xml', 'hidden'),
      chooseFile(
        `C:\\fakepath\\${PRIVATE_SENTINEL}.xml`,
        'ph-no-capture hidden',
      ),
    ];
    document.body.append(fixture);
    emulateRemoteConfig({});

    posthog = new PostHog();
    posthog.init(POSTHOG_TOKEN, {
      api_host: 'https://posthog.invalid',
      persistence: 'memory',
      capture_pageview: false,
      autocapture: false,
      ...POSTHOG_PRIVACY_CONFIG,
      session_recording: {
        ...POSTHOG_PRIVACY_CONFIG.session_recording,
        compress_events: false,
      },
      before_send: (event) => {
        if (event?.event === '$snapshot') snapshots.push(JSON.stringify(event));
        return null;
      },
    });
    posthog.startSessionRecording(true);
    for (const choose of choices) choose();
    posthog.stopSessionRecording();

    // `maskAllInputs` leaves file fields readable: without the class, the name is sent.
    expect(snapshots.join()).toContain('unmasked-field.xml');
    expect(snapshots.join()).not.toContain(PRIVATE_SENTINEL);
  });

  it('should drop console logs even when the project settings capture them', () => {
    const captured: string[] = [];
    const sent: string[] = [];
    const originalConsole = { ...console };
    emulateRemoteConfig({ logs: { captureConsoleLogs: true } });
    // The full bundle already holds the logs extension: nothing to download.
    testWindow.__PosthogExtensions__ = {
      ...testWindow.__PosthogExtensions__,
      loadExternalDependency: (_posthog, _kind, callback) => callback(),
    };

    posthog = new PostHog();
    posthog.init(POSTHOG_TOKEN, {
      api_host: 'https://posthog.invalid',
      persistence: 'memory',
      capture_pageview: false,
      autocapture: false,
      disable_session_recording: true,
      ...POSTHOG_PRIVACY_CONFIG,
      logs: {
        ...POSTHOG_PRIVACY_CONFIG.logs,
        beforeSend: [
          (record) => {
            captured.push(record.body);
            return record;
          },
          POSTHOG_PRIVACY_CONFIG.logs.beforeSend,
          (record) => {
            sent.push(record.body);
            return record;
          },
        ],
      },
      before_send: () => null,
    });
    console.debug(PRIVATE_SENTINEL);
    Object.assign(console, originalConsole);

    expect(captured.join()).toContain(PRIVATE_SENTINEL);
    expect(sent).toEqual([]);
  });
});

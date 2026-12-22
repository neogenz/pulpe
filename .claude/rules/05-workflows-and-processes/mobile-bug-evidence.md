---
description: Evidence required before and after fixing a bug reported on the iOS or Android app
paths:
  - "ios/**"
  - "android/**"
---

# Mobile Bug Evidence

A fix derived only from reading the code is a hypothesis: the path it closes exists, but nothing
shows it is the one users hit.

## Before fixing

- Look for the symptom in production data, separately for each platform the report names:
  - Railway backend logs for an affected user: request order, status and error codes, timing.
  - PostHog for the same user and window: screen sequence and events, filtered on `platform`.
- Example: the Android fingerprint loop showed in production as four `POST /encryption/validate-key`
  204 within three seconds, each followed by `403 ERR_AUTH_CLIENT_KEY_MISSING`, and PostHog
  showed `home → vault-unlock` four times in the same seconds.
- A platform with no trace in the data keeps its fix labelled as a hypothesis, even when the same
  report covers a platform with data.

## Reporting

- Report each platform on its own: what production data proves, what a device or emulator run
  proves, and what only unit tests cover.
- Never let one platform's proof stand for the other's.

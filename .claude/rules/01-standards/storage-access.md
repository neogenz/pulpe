---
description: Storage access must go through StorageService
paths:
  - "frontend/**/feature/**/*.ts"
  - "frontend/**/pattern/**/*.ts"
  - "frontend/**/core/storage/**"
---

# Storage Access

## Rule

**ALWAYS** use `StorageService` for `localStorage` and `sessionStorage` access.

**NEVER** call `localStorage.*` or `sessionStorage.*` directly in production code.

## Why

One registry says for each key which values are valid, where it is kept and whether sign-out clears it. The service checks values both ways, never throws, and clears the account's data on sign-out.

## How

### 1. Register the key

```typescript
// core/storage/storage-keys.ts
MY_KEY: 'pulpe-my-key',

// core/storage/storage-schemas.ts
[STORAGE_KEYS.MY_KEY]: {
  schema: z.boolean(),
  scope: 'user', // cleared at sign-out; 'app' stays on the device
  storage: 'local', // 'session' is gone when the tab closes
},
```

An `app` key also goes in the list of `storage.service.spec.ts`: it is what stays in the browser after sign-out.

### 2. Use StorageService

The key decides the type of the value and the storage.

```typescript
readonly #storage = inject(StorageService);

this.#storage.get(STORAGE_KEYS.MY_KEY); // boolean | null
this.#storage.set(STORAGE_KEYS.MY_KEY, true);
this.#storage.remove(STORAGE_KEYS.MY_KEY);
```

### 3. Changing what a key holds

There is no migration: a stored value the new schema refuses reads as `null`. Keep the schema accepting what installed browsers hold, or use a new key.

### 4. For feature components

If a feature needs storage access for a `core/` concern (e.g., analytics), delegate to the core service instead of accessing storage directly.

## Exceptions

E2E and unit test setup code.

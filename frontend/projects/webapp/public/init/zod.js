// Zod tries `new Function` when the first schema is created: the CSP blocks it and
// reports a violation on every page load. Set before the app creates any schema.
globalThis.__zod_globalConfig = { jitless: true };

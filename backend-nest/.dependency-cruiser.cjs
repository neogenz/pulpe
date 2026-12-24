const SPEC = '\\.spec\\.ts$';

/** The import rules between backend layers and modules. See ADR-0020. */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: {
        path: [
          '^src/modules/[^/]+/(application|infrastructure)/',
          'node_modules/(@nestjs|@supabase|zod)/',
        ],
      },
    },
    {
      name: 'use-cases-know-no-entry-point',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/application/', pathNot: SPEC },
      to: {
        path: '^src/modules/[^/]+/infrastructure/(http|mappers|tools|scheduler)/',
      },
    },
    {
      name: 'other-modules-use-the-front-door',
      comment:
        'The use cases, the domain types and the files at the root of a module are public. Its infrastructure is not, except the repositories listed here, which other modules read.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/', pathNot: SPEC },
      to: {
        path: '^src/modules/[^/]+/infrastructure/',
        pathNot: [
          '^src/modules/$1/',
          '/supabase-(budget|budget-template|user)\\.repository\\.ts$',
        ],
      },
    },
    {
      name: 'no-encryption-internal-leak',
      comment:
        'Everything outside the encryption module goes through ENCRYPTION_PORT: its internal classes expose wrap, unwrap and recovery primitives that the port hides. See ADR-0008.',
      severity: 'error',
      from: { path: '^src/(?!modules/encryption/)' },
      to: { path: '^src/modules/encryption/(application|infrastructure)/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: './tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      mainFields: ['main', 'types'],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};

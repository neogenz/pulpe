import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const BACKEND_ROOT = resolve(__dirname, '../..');

const USER_REPOSITORY =
  '@modules/user/infrastructure/persistence/supabase-user.repository';
const TAG_REPOSITORY =
  '@modules/tag/infrastructure/persistence/supabase-tag.repository';
const CRYPTO =
  '@modules/encryption/infrastructure/crypto/aes-gcm.crypto-service';
const TAG_USE_CASE = '@modules/tag/application/create-tag.use-case';

/** A file, the one import it holds, and the rules that import must break. */
const IMPORTS: [file: string, imported: string, broken: string[]][] = [
  ['modules/tag/domain/a.ts', TAG_USE_CASE, ['domain-is-pure']],
  ['modules/tag/domain/b.ts', TAG_REPOSITORY, ['domain-is-pure']],
  ['modules/tag/domain/c.ts', '@nestjs/common', ['domain-is-pure']],
  ['modules/tag/domain/d.ts', '@supabase/supabase-js', ['domain-is-pure']],
  ['modules/tag/domain/e.ts', 'zod', ['domain-is-pure']],
  ['modules/tag/domain/f.ts', '@modules/user/domain/user.entity', []],
  [
    'modules/tag/application/a.use-case.ts',
    '../infrastructure/mappers/tag.mapper',
    ['use-cases-know-no-entry-point'],
  ],
  ['modules/tag/application/b.use-case.ts', TAG_REPOSITORY, []],
  ['modules/budget/application/a.use-case.ts', TAG_USE_CASE, []],
  ['modules/budget/application/b.use-case.ts', USER_REPOSITORY, []],
  [
    'modules/budget/application/c.use-case.ts',
    TAG_REPOSITORY,
    ['other-modules-use-the-front-door'],
  ],
  ['modules/budget/application/c.use-case.spec.ts', TAG_REPOSITORY, []],
  ['common/a.ts', CRYPTO, ['no-encryption-internal-leak']],
  ['common/b.spec.ts', CRYPTO, ['no-encryption-internal-leak']],
  ['common/c.ts', './d', ['no-circular']],
  // A cycle is reported once.
  ['common/d.ts', './c', []],
];

const TARGETS = [
  'modules/user/infrastructure/persistence/supabase-user.repository.ts',
  'modules/user/domain/user.entity.ts',
  'modules/tag/infrastructure/persistence/supabase-tag.repository.ts',
  'modules/tag/infrastructure/mappers/tag.mapper.ts',
  'modules/tag/application/create-tag.use-case.ts',
  'modules/encryption/infrastructure/crypto/aes-gcm.crypto-service.ts',
];

// A rule whose pattern matches nothing passes on the real sources, so each one
// runs here on an import it must refuse.
describe('dependency-cruiser rules', () => {
  const root = mkdtempSync(join(tmpdir(), 'dependency-rules-'));
  afterAll(() => rmSync(root, { recursive: true }));

  const write = (file: string, content: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  };

  it('refuses each forbidden import, and only those', () => {
    copyFileSync(
      join(BACKEND_ROOT, 'tsconfig.json'),
      join(root, 'tsconfig.json'),
    );
    symlinkSync(join(BACKEND_ROOT, 'node_modules'), join(root, 'node_modules'));
    for (const target of TARGETS) write(`src/${target}`, 'export type T = 1;');
    for (const [file, imported] of IMPORTS) {
      write(
        `src/${file}`,
        `import type { T } from '${imported}';\nexport type { T };\n`,
      );
    }

    const { stdout, stderr } = spawnSync(
      join(BACKEND_ROOT, 'node_modules/.bin/depcruise'),
      [
        '--config',
        join(BACKEND_ROOT, '.dependency-cruiser.cjs'),
        '--output-type',
        'json',
        'src',
      ],
      { cwd: root, encoding: 'utf-8' },
    );
    expect(stderr).toBe('');
    const { violations } = JSON.parse(stdout).summary as {
      violations: { from: string; rule: { name: string; severity: string } }[];
    };

    // Only an 'error' makes `lint:arch` fail: a rule at 'warn' lets the import in.
    const brokenBy = (file: string) =>
      violations
        .filter(
          ({ from, rule }) =>
            from === `src/${file}` && rule.severity === 'error',
        )
        .map(({ rule }) => rule.name);
    expect(IMPORTS.map(([file]) => [file, brokenBy(file)])).toEqual(
      IMPORTS.map(([file, , broken]) => [file, broken]),
    );
  }, 30_000);
});

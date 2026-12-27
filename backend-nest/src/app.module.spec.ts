import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { AuthGuard } from '@common/guards/auth.guard';
import { AppModule } from './app.module';

describe('AppModule', () => {
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });

  afterAll(() => module?.close());

  it('should compile the module (detects missing DI providers)', () => {
    expect(module).toBeDefined();
  });

  it('asks for a signed-in user on every controller but these', () => {
    const others = [...module.get(ModulesContainer).values()]
      .flatMap(({ controllers }) => [...controllers.values()])
      .map(({ name, metatype }) => {
        const guards: { name: string }[] =
          Reflect.getMetadata(GUARDS_METADATA, metatype!) ?? [];
        return [name, guards.map((guard) => guard.name)] as const;
      })
      .filter(([, guards]) => !guards.includes(AuthGuard.name));

    expect(Object.fromEntries(others)).toEqual({
      AppVersionController: [],
      DemoController: [],
      McpController: ['McpTokenGuard'],
      ProtectedResourceMetadataController: [],
    });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import { whatsNewResponseSchema } from 'pulpe-shared';
import request from 'supertest';
import { httpApp } from '@/test/http-app';
import { WhatsNewController } from './whats-new.controller';

let app: INestApplication;

beforeAll(async () => {
  app = await httpApp(WhatsNewController, [], {
    emailByToken: { 'valid-token': 'user@example.com' },
    errorFilter: false,
  });
});

afterAll(async () => {
  await app?.close();
});

const read = async (platform: string, query: Record<string, string>) => {
  const response = await request(app.getHttpServer())
    .get(`/api/v1/whats-new/${platform}`)
    .set('Authorization', 'Bearer valid-token')
    .set('x-client-key', 'ab'.repeat(32))
    .query(query)
    .expect(200);
  return whatsNewResponseSchema.parse(response.body).data.entries;
};

describe('GET /api/v1/whats-new', () => {
  it.each([
    ['ios', '1.1.0', '1.0.4'],
    ['android', '0.43.0', '0.42.0'],
  ])(
    'answers 401 on %s without a bearer token',
    async (platform, currentVersion, lastSeenVersion) => {
      await request(app.getHttpServer())
        .get(`/api/v1/whats-new/${platform}`)
        .query({ currentVersion, lastSeenVersion })
        .expect(401);
    },
  );

  it('answers the releases since the last seen version', async () => {
    const [latest] = await read('ios', {
      currentVersion: '1.1.0',
      lastSeenVersion: '1.0.4',
    });

    expect(latest.title).toBe('Nouveautés de la version 1.1.0');
  });

  it('answers in the requested product locale', async () => {
    const [latest] = await read('ios', {
      currentVersion: '1.3.2',
      lastSeenVersion: '1.3.1',
      locale: 'de',
    });

    expect(latest.title).toBe('Neu in Version 1.3.2');
    expect(latest.body).toContain('Monatsverlauf');
  });

  it('answers no entry for an upgrade without release data', async () => {
    expect(
      await read('ios', { currentVersion: '1.1.1', lastSeenVersion: '1.1.0' }),
    ).toEqual([]);
  });

  it('answers the Android releases', async () => {
    const entries = await read('android', {
      currentVersion: '99.99.99',
      lastSeenVersion: '0.0.0',
    });

    expect(entries.length).toBeGreaterThan(0);
  });
});

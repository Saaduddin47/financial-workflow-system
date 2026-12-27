import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './test-app.js';

const SECRET = 'a-secret-only-for-this-test';
let ctx: TestApp;

beforeAll(async () => {
  process.env.CRON_SECRET = SECRET;
  ctx = await createTestApp();
});

afterAll(async () => {
  delete process.env.CRON_SECRET;
  await ctx?.app.close();
});

it('runs the background jobs only for the scheduler', async () => {
  const run = (authorization?: string) => {
    const call = request(ctx.server).get('/api/jobs/run');
    return authorization ? call.set('Authorization', authorization) : call;
  };
  await run().expect(401);
  await run('Bearer something-else').expect(401);
  const { body } = await run(`Bearer ${SECRET}`).expect(200);
  expect(body).toEqual({ escalated: expect.any(Number), emailed: expect.any(Number) });
});

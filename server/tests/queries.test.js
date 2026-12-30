import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import {
  createAuthCookieForAdmin,
  initTestDatabase,
  resetTestDatabase,
  seedAdmin,
  teardownTestDatabase,
} from './setup/testDb.js';

describe('Contact Query Management Module (Jest + Supertest)', () => {
  let adminCookie;

  beforeAll(async () => {
    await initTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    const admin = await seedAdmin();
    adminCookie = createAuthCookieForAdmin(admin);
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('submits valid queries with HTML sanitization, lists/filters them as admin, updates status, and deletes them', async () => {
    const submitRes = await request(app)
      .post('/api/queries')
      .send({
        name: '<b>Priya Verma</b>',
        email: 'Priya@Example.com',
        subject: 'Internship Question <script>alert(1)</script>',
        message: 'Hello team, when do summer backend internships open?',
      });
    expect(submitRes.status).toBe(201);
    const queryId = submitRes.body.data.query.id;
    expect(submitRes.body.data.query.status).toBe('NEW');

    // View detail as admin and verify sanitized text
    const detailRes = await request(app)
      .get(`/api/queries/${queryId}`)
      .set('Cookie', adminCookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.query.name).toBe('Priya Verma');
    expect(detailRes.body.data.query.email).toBe('priya@example.com');
    expect(detailRes.body.data.query.subject).not.toContain('<script>');

    // List with name & email filters
    const listRes = await request(app)
      .get('/api/queries?name=Priya&email=priya@example.com&status=NEW')
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.queries).toHaveLength(1);

    // Update status: NEW -> IN_PROGRESS -> RESOLVED -> CLOSED
    for (const status of ['IN_PROGRESS', 'RESOLVED', 'CLOSED']) {
      const patchRes = await request(app)
        .patch(`/api/queries/${queryId}/status`)
        .set('Cookie', adminCookie)
        .send({ status });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.query.status).toBe(status);
    }

    // Cannot transition out of CLOSED
    const badStatus = await request(app)
      .patch(`/api/queries/${queryId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'NEW' });
    expect(badStatus.status).toBe(400);

    // Delete query
    const delRes = await request(app)
      .delete(`/api/queries/${queryId}`)
      .set('Cookie', adminCookie);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deletedQueryId).toBe(queryId);

    // Deleting again returns 404
    const missingDel = await request(app)
      .delete(`/api/queries/${queryId}`)
      .set('Cookie', adminCookie);
    expect(missingDel.status).toBe(404);
  });

  it('rejects invalid query data, honeypot spam, and unauthorized admin access', async () => {
    const emptyRes = await request(app).post('/api/queries').send({});
    expect(emptyRes.status).toBe(400);

    const spamRes = await request(app).post('/api/queries').send({
      name: 'Bot',
      email: 'bot@spam.net',
      subject: 'Spam offer',
      message: 'This is a spam message with honeypot populated.',
      website: 'https://spam.example.com',
    });
    expect(spamRes.status).toBe(400);

    expect((await request(app).get('/api/queries')).status).toBe(401);
    expect((await request(app).patch('/api/queries/1/status').send({ status: 'CLOSED' })).status).toBe(401);
    expect((await request(app).delete('/api/queries/1')).status).toBe(401);
  });
});

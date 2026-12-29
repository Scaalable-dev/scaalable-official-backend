import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  initTestDatabase,
  resetTestDatabase,
  seedAdmin,
  teardownTestDatabase,
} from './setup/testDb.js';

describe('Admin Authentication & Authorization (Jest + Supertest)', () => {
  let admin;

  beforeAll(async () => {
    await initTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    admin = await seedAdmin();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('logs in successfully, sets HttpOnly cookie, and excludes password_hash & raw token from JSON', async () => {
    const res = await request(app)
      .post('/api/admin/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: `  ${admin.email.toUpperCase()} `, password: admin.password });

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['cache-control']).toBe('no-store');

    const cookies = res.headers['set-cookie'] || [];
    const authCookie = cookies.find((c) => c.startsWith(`${env.auth.cookieName}=`));
    expect(authCookie).toBeDefined();
    expect(authCookie).toMatch(/HttpOnly/i);
    expect(authCookie).toMatch(/SameSite=Lax/i);

    expect(res.body.success).toBe(true);
    expect(res.body.data.admin.email).toBe(admin.email);
    expect(res.body.data.admin.password_hash).toBeUndefined();
    expect(res.body.data.token).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(admin.passwordHash);
  });

  it('fails login on invalid email and invalid password with 401 without setting a cookie', async () => {
    const badEmailRes = await request(app)
      .post('/api/admin/login')
      .send({ email: 'unknown@career.test', password: admin.password });

    expect(badEmailRes.status).toBe(401);
    expect(badEmailRes.body.message).toBe('Invalid email or password.');
    expect(badEmailRes.headers['set-cookie']).toBeUndefined();

    const badPassRes = await request(app)
      .post('/api/admin/login')
      .send({ email: admin.email, password: 'WrongPassword!999' });

    expect(badPassRes.status).toBe(401);
    expect(badPassRes.body.message).toBe('Invalid email or password.');
    expect(badPassRes.headers['set-cookie']).toBeUndefined();
  });

  it('fails login with 400 when credentials are missing', async () => {
    const res = await request(app).post('/api/admin/login').send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Request validation failed.');
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects GET /api/admin/me when authentication is missing, invalid, or expired', async () => {
    // Missing auth
    const missingRes = await request(app).get('/api/admin/me');
    expect(missingRes.status).toBe(401);

    // Invalid JWT
    const invalidRes = await request(app)
      .get('/api/admin/me')
      .set('Cookie', `${env.auth.cookieName}=invalid.jwt.token`);
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.body.message).toBe('Invalid authentication token.');

    // Expired JWT
    const expiredToken = jwt.sign(
      { sub: String(admin.id), email: admin.email, role: admin.role, type: 'admin_access' },
      env.auth.jwtSecret,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    const expiredRes = await request(app)
      .get('/api/admin/me')
      .set('Cookie', `${env.auth.cookieName}=${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.message).toMatch(/expired/i);
  });

  it('returns authenticated admin on GET /api/admin/me and clears session on POST /api/admin/logout', async () => {
    const agent = request.agent(app);

    const loginRes = await agent
      .post('/api/admin/login')
      .send({ email: admin.email, password: admin.password });
    expect(loginRes.status).toBe(200);

    const meRes = await agent.get('/api/admin/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.admin.email).toBe(admin.email);
    expect(meRes.body.data.admin.password_hash).toBeUndefined();

    const logoutRes = await agent.post('/api/admin/logout');
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['set-cookie'][0]).toMatch(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);

    const afterLogoutRes = await agent.get('/api/admin/me');
    expect(afterLogoutRes.status).toBe(401);
  });

  it('rejects disallowed CORS origins and has no public registration route', async () => {
    const corsRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://malicious.example.com');
    expect(corsRes.status).toBe(403);

    const regRes = await request(app)
      .post('/api/admin/register')
      .send({ name: 'Attacker', email: 'a@b.com', password: 'Password!123' });
    expect(regRes.status).toBe(404);
  });
});

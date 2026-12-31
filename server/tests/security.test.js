import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import { isValidGoogleDriveUrl, normalizeGoogleDriveUrl } from '../src/validators/applicationValidator.js';
import {
  createAuthCookieForAdmin,
  initTestDatabase,
  resetTestDatabase,
  seedAdmin,
  teardownTestDatabase,
} from './setup/testDb.js';

describe('Security & Access Control Matrix (Jest + Supertest)', () => {
  let adminCookie;
  let viewerCookie;

  beforeAll(async () => {
    await initTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    const admin = await seedAdmin({ email: 'admin@career.test', role: 'ADMIN' });
    const viewer = await seedAdmin({ name: 'Viewer', email: 'viewer@career.test', role: 'VIEWER' });
    adminCookie = createAuthCookieForAdmin(admin);
    viewerCookie = createAuthCookieForAdmin(viewer);
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('blocks unauthenticated public users on all 19 admin-only endpoints with 401', async () => {
    const protectedEndpoints = [
      ['get', '/api/admin/me'],
      ['get', '/api/admin/dashboard'],
      ['post', '/api/jobs', { title: 'Unauth Job' }],
      ['get', '/api/jobs/admin/all'],
      ['get', '/api/jobs/admin/1'],
      ['put', '/api/jobs/1', { title: 'Hacked' }],
      ['patch', '/api/jobs/1/publish'],
      ['patch', '/api/jobs/1/close'],
      ['delete', '/api/jobs/1'],
      ['get', '/api/applications'],
      ['get', '/api/applications/1'],
      ['patch', '/api/applications/1/status', { status: 'SELECTED' }],
      ['post', '/api/applications/1/notes', { note: 'Unauthorized' }],
      ['get', '/api/applications/1/notes'],
      ['get', '/api/queries'],
      ['get', '/api/queries/1'],
      ['patch', '/api/queries/1/status', { status: 'CLOSED' }],
      ['delete', '/api/queries/1'],
    ];

    for (const [method, endpoint, body] of protectedEndpoints) {
      const req = request(app)[method](endpoint);
      const res = body ? await req.send(body) : await req;
      expect(res.status).toBe(401);
    }
  });

  it('rejects non-admin roles with 403 and sends Cache-Control: no-store to authenticated admins', async () => {
    const forbidden = await request(app)
      .get('/api/admin/dashboard')
      .set('Cookie', viewerCookie);
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .get('/api/admin/me')
      .set('Cookie', adminCookie);
    expect(allowed.status).toBe(200);
    expect(allowed.headers['cache-control']).toBe('no-store');
  });

  it('strictly validates public Google Drive CV URLs and blocks spoofed origins and static paths', async () => {
    expect(isValidGoogleDriveUrl('https://evil.com/file/d/1AbCdEfGhIjKlMnOp/view')).toBe(false);
    expect(isValidGoogleDriveUrl('https://drive.google.com.evil.com/file/d/1AbCdEfGhIjKlMnOp/view')).toBe(false);
    expect(isValidGoogleDriveUrl('http://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view')).toBe(false);
    expect(isValidGoogleDriveUrl('javascript:alert(1)')).toBe(false);
    expect(
      normalizeGoogleDriveUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing'),
    ).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view');
    expect(
      normalizeGoogleDriveUrl('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp'),
    ).toBe('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view');
    expect(
      normalizeGoogleDriveUrl('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp', {
        allowFolders: false,
      }),
    ).toBeNull();
    expect(
      normalizeGoogleDriveUrl('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp', {
        allowFolders: true,
      }),
    ).toBe('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp');

    const staticAttempt = await request(app).get('/uploads/resumes/anything.pdf');
    expect(staticAttempt.status).toBe(404);
  });

  it('exposes public health endpoint and handles unknown routes & invalid JSON safely', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');

    const notFound = await request(app).get('/api/nonexistent-route');
    expect(notFound.status).toBe(404);

    const badJson = await request(app)
      .post('/api/admin/login')
      .set('Content-Type', 'application/json')
      .send('{broken');
    expect(badJson.status).toBe(400);
  });
});

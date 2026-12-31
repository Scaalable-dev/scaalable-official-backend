import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';
import {
  createAuthCookieForAdmin,
  initTestDatabase,
  resetTestDatabase,
  seedAdmin,
  teardownTestDatabase,
} from './setup/testDb.js';

describe('Admin Dashboard Statistics API (Jest + Supertest)', () => {
  let admin;
  let adminCookie;

  beforeAll(async () => {
    await initTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    admin = await seedAdmin();
    adminCookie = createAuthCookieForAdmin(admin);
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('blocks unauthorized access with 401', async () => {
    const res = await request(app).get('/api/admin/dashboard');
    expect(res.status).toBe(401);
  });

  it('handles empty tables cleanly with zero counts and empty arrays', async () => {
    const res = await request(app)
      .get('/api/admin/dashboard')
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.jobs).toEqual({ total: 0, published: 0, draft: 0, closed: 0 });
    expect(res.body.data.applications).toEqual({
      total: 0,
      pending: 0,
      underReview: 0,
      shortlisted: 0,
      interviewScheduled: 0,
      rejected: 0,
      selected: 0,
    });
    expect(res.body.data.queries).toEqual({
      total: 0,
      new: 0,
      inProgress: 0,
      resolved: 0,
      closed: 0,
    });
    expect(res.body.data.recentApplications).toEqual([]);
    expect(res.body.data.recentQueries).toEqual([]);
    expect(res.body.data.recentJobs).toEqual([]);
  });

  it('returns accurate aggregated counts, latest 5 records, and no private paths or password hashes', async () => {
    // Seed 7 jobs (5 PUBLISHED, 1 DRAFT, 1 CLOSED)
    const jobIds = [];
    for (const [idx, status] of ['PUBLISHED', 'PUBLISHED', 'PUBLISHED', 'PUBLISHED', 'PUBLISHED', 'DRAFT', 'CLOSED'].entries()) {
      const r = await request(app)
        .post('/api/jobs')
        .set('Cookie', adminCookie)
        .send({
          title: `Role #${idx + 1}`,
          department: 'Engineering',
          description: 'Detailed engineering role description.',
          location: 'Remote',
          employment_type: 'FULL_TIME',
          status,
        });
      jobIds.push(r.body.data.job.id);
    }

    // Seed 6 applications across statuses
    const appStatuses = ['PENDING', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'REJECTED', 'SELECTED'];
    for (const [idx, status] of appStatuses.entries()) {
      const [ins] = await pool.execute(
        `INSERT INTO applications (job_id, name, email, phone, experience, resume_url, cover_letter, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
        [
          jobIds[0],
          `Applicant ${idx + 1}`,
          `applicant${idx + 1}@example.com`,
          '5551234567',
          '3 years',
          `https://drive.google.com/file/d/1DashboardSeedCvId0000${idx + 1}/view`,
          null,
        ],
      );
      if (status !== 'PENDING') {
        await pool.execute('UPDATE applications SET status = ? WHERE id = ?', [status, ins.insertId]);
      }
    }

    // Seed 6 queries across statuses
    for (let i = 1; i <= 6; i += 1) {
      await pool.execute(
        `INSERT INTO queries (name, email, subject, message, status) VALUES (?, ?, ?, ?, 'NEW')`,
        [`Visitor ${i}`, `v${i}@example.com`, `Subject ${i}`, 'Detailed inquiry message body text.'],
      );
    }
    await pool.execute('UPDATE queries SET status = ? WHERE id = ?', ['IN_PROGRESS', 1]);
    await pool.execute('UPDATE queries SET status = ? WHERE id = ?', ['RESOLVED', 2]);
    await pool.execute('UPDATE queries SET status = ? WHERE id = ?', ['CLOSED', 3]);

    const res = await request(app)
      .get('/api/admin/dashboard')
      .set('Cookie', adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.jobs).toEqual({ total: 7, published: 5, draft: 1, closed: 1 });
    expect(res.body.data.applications).toEqual({
      total: 6,
      pending: 1,
      underReview: 1,
      shortlisted: 1,
      interviewScheduled: 1,
      rejected: 1,
      selected: 1,
    });
    expect(res.body.data.queries).toEqual({
      total: 6,
      new: 3,
      inProgress: 1,
      resolved: 1,
      closed: 1,
    });
    expect(res.body.data.recentApplications).toHaveLength(5);
    expect(res.body.data.recentQueries).toHaveLength(5);
    expect(res.body.data.recentJobs).toHaveLength(5);
    expect(res.body.data.recentJobs.every((j) => j.status === 'PUBLISHED')).toBe(true);

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('password_hash');
    expect(res.body.data.recentApplications[0].resume_url).toContain('https://drive.google.com/file/d/');
  });
});

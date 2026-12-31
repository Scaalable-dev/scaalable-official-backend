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

describe('Job Management Module (Jest + Supertest)', () => {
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

  const sampleJob = (overrides = {}) => ({
    title: 'Senior Backend Engineer',
    department: 'Engineering',
    description: 'Build scalable Node.js and MySQL REST APIs for our platform.',
    requirements: '4+ years Node.js, Express, and MySQL.',
    responsibilities: 'Own backend architecture and tests.',
    location: 'Remote',
    employment_type: 'FULL_TIME',
    experience: '4-6 years',
    salary_min: 100000,
    salary_max: 140000,
    deadline: '2027-06-30',
    status: 'DRAFT',
    ...overrides,
  });

  it('creates, retrieves, updates, publishes, closes, and deletes a job while preserving applications', async () => {
    // Create draft
    const createRes = await request(app)
      .post('/api/jobs')
      .set('Cookie', adminCookie)
      .send(sampleJob());
    expect(createRes.status).toBe(201);
    const jobId = createRes.body.data.job.id;
    expect(createRes.body.data.job.status).toBe('DRAFT');

    // Public cannot access draft
    expect((await request(app).get(`/api/jobs/${jobId}`)).status).toBe(404);

    // Admin can inspect draft
    const adminGet = await request(app)
      .get(`/api/jobs/admin/${jobId}`)
      .set('Cookie', adminCookie);
    expect(adminGet.status).toBe(200);
    expect(adminGet.body.data.job.id).toBe(jobId);

    // Update job
    const updateRes = await request(app)
      .put(`/api/jobs/${jobId}`)
      .set('Cookie', adminCookie)
      .send({ title: 'Staff Backend Engineer', salary_max: 165000 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.job.title).toBe('Staff Backend Engineer');
    expect(updateRes.body.data.job.salary_max).toBe(165000);

    // Cannot close a draft directly
    const closeDraft = await request(app)
      .patch(`/api/jobs/${jobId}/close`)
      .set('Cookie', adminCookie);
    expect(closeDraft.status).toBe(400);

    // Publish job
    const publishRes = await request(app)
      .patch(`/api/jobs/${jobId}/publish`)
      .set('Cookie', adminCookie);
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.job.status).toBe('PUBLISHED');

    // Public can now view published job (without admin_id)
    const pubDetail = await request(app).get(`/api/jobs/${jobId}`);
    expect(pubDetail.status).toBe(200);
    expect(pubDetail.body.data.job.admin_id).toBeUndefined();

    // Link a candidate application to verify preservation on job delete
    await pool.execute(
      `INSERT INTO applications (job_id, name, email, phone, experience, resume_url, cover_letter, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [jobId, 'Jane Doe', 'jane@example.com', '5551234567', '3 years', 'https://drive.google.com/file/d/1JobPreserveSeedCvId01/view', null],
    );

    // Close job -> hidden from public again
    const closeRes = await request(app)
      .patch(`/api/jobs/${jobId}/close`)
      .set('Cookie', adminCookie);
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.job.status).toBe('CLOSED');
    expect((await request(app).get(`/api/jobs/${jobId}`)).status).toBe(404);

    // Delete job -> application preserved with job_id = NULL
    const deleteRes = await request(app)
      .delete(`/api/jobs/${jobId}`)
      .set('Cookie', adminCookie);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.deletedJobId).toBe(jobId);
    expect(deleteRes.body.data.preservedApplications).toBe(1);

    const [apps] = await pool.execute('SELECT id, job_id FROM applications WHERE id = ?', [1]);
    expect(apps.length).toBe(1);
    expect(apps[0].job_id).toBeNull();
  });

  it('supports public & admin search, filters, sorting, pagination, and prevents public draft access', async () => {
    const seeds = [
      sampleJob({ title: 'Alpha Draft Role', status: 'DRAFT', department: 'Engineering', location: 'Remote' }),
      sampleJob({ title: 'Backend Intern', status: 'PUBLISHED', department: 'Engineering', location: 'Remote', employment_type: 'INTERNSHIP' }),
      sampleJob({ title: 'Product Designer', status: 'PUBLISHED', department: 'Design', location: 'Bengaluru', employment_type: 'FULL_TIME' }),
      sampleJob({ title: 'Closed QA Role', status: 'CLOSED', department: 'Quality', location: 'Mumbai', employment_type: 'CONTRACT' }),
    ];

    for (const payload of seeds) {
      const r = await request(app).post('/api/jobs').set('Cookie', adminCookie).send(payload);
      expect(r.status).toBe(201);
    }

    // Public list ignores ?status=DRAFT and returns only the 2 published jobs
    const pubList = await request(app).get('/api/jobs?status=DRAFT');
    expect(pubList.status).toBe(200);
    expect(pubList.body.data.jobs).toHaveLength(2);
    expect(pubList.body.data.jobs.every((j) => j.status === 'PUBLISHED')).toBe(true);

    // Public search + filter
    const searchRes = await request(app).get(
      '/api/jobs?search=Intern&department=Engineering&location=Remote&employment_type=INTERNSHIP',
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.jobs).toHaveLength(1);
    expect(searchRes.body.data.jobs[0].title).toBe('Backend Intern');

    // Admin pagination & sorting
    const page1 = await request(app)
      .get('/api/jobs/admin/all?page=1&limit=2&sort_by=title&sort_order=asc')
      .set('Cookie', adminCookie);
    expect(page1.status).toBe(200);
    expect(page1.body.data.jobs).toHaveLength(2);
    expect(page1.body.data.pagination).toMatchObject({
      page: 1,
      limit: 2,
      total: 4,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });
    expect(page1.body.data.jobs[0].title).toBe('Alpha Draft Role');
  });

  it('rejects invalid job payloads and malformed job IDs with 400', async () => {
    const badSalary = await request(app)
      .post('/api/jobs')
      .set('Cookie', adminCookie)
      .send(sampleJob({ salary_min: 150000, salary_max: 100000 }));
    expect(badSalary.status).toBe(400);

    const badDate = await request(app)
      .post('/api/jobs')
      .set('Cookie', adminCookie)
      .send(sampleJob({ deadline: '2026-02-31' }));
    expect(badDate.status).toBe(400);

    const badId = await request(app).get('/api/jobs/not-a-number');
    expect(badId.status).toBe(400);
  });
});

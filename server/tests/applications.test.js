import fsp from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import {
  createAuthCookieForAdmin,
  initTestDatabase,
  resetTestDatabase,
  seedAdmin,
  teardownTestDatabase,
} from './setup/testDb.js';

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const SAMPLE_DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);

const listStoredResumes = async () => {
  try {
    return await fsp.readdir(env.storage.resumesDir);
  } catch {
    return [];
  }
};

const buildExperiencedFields = (jobId) => ({
  ...(jobId !== undefined ? { job_id: String(jobId) } : {}),
  full_name: 'Alice Johnson',
  email: 'alice@example.com',
  phone: '+91 9876543210',
  current_location: 'Bengaluru, India',
  linkedin_url: 'https://www.linkedin.com/in/alice-johnson',
  github_url: 'https://github.com/alicejohnson',
  portfolio_url: 'https://alice.dev',
  total_experience: '4.5',
  relevant_experience: '3.5',
  current_employment_status: 'EMPLOYED',
  current_company: 'Acme Tech Solutions',
  current_designation: 'Software Engineer',
  current_ctc: '1400000',
  expected_ctc: '1900000',
  notice_period: '30_DAYS',
  highest_qualification: 'B.Tech',
  specialization: 'Computer Science',
  college_name: 'National Institute of Technology',
  graduation_year: '2021',
  cgpa_or_percentage: '8.7 CGPA',
  skills: JSON.stringify(['JavaScript', 'React', 'Node.js', 'MySQL']),
  cover_letter: 'Excited about contributing to your backend engineering team.',
  privacy_consent: 'true',
});

const buildFresherFields = (jobId) => ({
  ...(jobId !== undefined ? { job_id: String(jobId) } : {}),
  full_name: 'Rohan Kulkarni',
  email: 'rohan.fresher@example.com',
  phone: '9876501234',
  current_location: 'Pune, India',
  total_experience: '0',
  relevant_experience: '0',
  current_employment_status: 'STUDENT',
  expected_ctc: '600000',
  notice_period: 'IMMEDIATE',
  highest_qualification: 'B.E.',
  specialization: 'Information Technology',
  college_name: 'Pune Institute of Computer Technology',
  graduation_year: '2026',
  cgpa_or_percentage: '86%',
  skills: JSON.stringify(['JavaScript', 'Node.js', 'SQL']),
  privacy_consent: 'true',
});

const applyFields = (req, fields) => {
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) {
      req.field(key, String(value));
    }
  }
  return req;
};

describe('Enhanced Candidate Application Management Module (Jest + Supertest)', () => {
  let admin;
  let adminCookie;
  let publishedJobId;
  let draftJobId;

  beforeAll(async () => {
    await initTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    admin = await seedAdmin();
    adminCookie = createAuthCookieForAdmin(admin);

    const pubRes = await request(app)
      .post('/api/jobs')
      .set('Cookie', adminCookie)
      .send({
        title: 'Backend Engineer',
        department: 'Engineering',
        description: 'Build reliable backend APIs with Node.js and MySQL.',
        location: 'Bengaluru',
        employment_type: 'FULL_TIME',
        status: 'PUBLISHED',
      });
    publishedJobId = pubRes.body.data.job.id;

    const draftRes = await request(app)
      .post('/api/jobs')
      .set('Cookie', adminCookie)
      .send({
        title: 'Unpublished Draft',
        department: 'Engineering',
        description: 'Internal draft posting not open for public applications.',
        location: 'Remote',
        employment_type: 'FULL_TIME',
        status: 'DRAFT',
      });
    draftJobId = draftRes.body.data.job.id;
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('submits an experienced application linked to a published job (with resume + additional document), returns clean response, and exposes all fields to admin', async () => {
    const req = applyFields(
      request(app).post('/api/applications'),
      buildExperiencedFields(publishedJobId),
    )
      .attach('resume', SAMPLE_PDF, { filename: 'alice_cv.pdf', contentType: 'application/pdf' })
      .attach('additional_document', SAMPLE_DOCX, {
        filename: 'portfolio_summary.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

    const submitRes = await req;
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.success).toBe(true);
    expect(submitRes.body.message).toBe('Application submitted successfully');
    expect(submitRes.body.data).toEqual({
      applicationId: expect.any(Number),
      status: 'PENDING',
    });
    expect(JSON.stringify(submitRes.body)).not.toContain('uploads');
    expect(JSON.stringify(submitRes.body)).not.toContain('resume_');

    const appId = submitRes.body.data.applicationId;

    // Admin views complete application details
    const detailRes = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Cookie', adminCookie);
    expect(detailRes.status).toBe(200);
    const appData = detailRes.body.data.application;
    expect(appData).toMatchObject({
      id: appId,
      job_id: publishedJobId,
      full_name: 'Alice Johnson',
      email: 'alice@example.com',
      phone: '+91 9876543210',
      current_location: 'Bengaluru, India',
      linkedin_url: 'https://www.linkedin.com/in/alice-johnson',
      github_url: 'https://github.com/alicejohnson',
      portfolio_url: 'https://alice.dev',
      total_experience: 4.5,
      relevant_experience: 3.5,
      current_employment_status: 'EMPLOYED',
      current_company: 'Acme Tech Solutions',
      current_designation: 'Software Engineer',
      current_ctc: 1400000,
      expected_ctc: 1900000,
      notice_period: '30_DAYS',
      highest_qualification: 'B.Tech',
      specialization: 'Computer Science',
      college_name: 'National Institute of Technology',
      graduation_year: 2021,
      cgpa_or_percentage: '8.7 CGPA',
      skills: ['JavaScript', 'React', 'Node.js', 'MySQL'],
      cover_letter: 'Excited about contributing to your backend engineering team.',
      privacy_consent: true,
      has_resume: true,
      resume_download_url: `/api/applications/${appId}/resume`,
      has_additional_document: true,
      additional_document_download_url: `/api/applications/${appId}/document`,
      status: 'PENDING',
    });

    // Admin list returns full structured fields and filters by employment_status & notice_period
    const listRes = await request(app)
      .get('/api/applications?search=alice&current_employment_status=EMPLOYED&notice_period=30_DAYS')
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.applications).toHaveLength(1);
    expect(listRes.body.data.applications[0].skills).toEqual(['JavaScript', 'React', 'Node.js', 'MySQL']);

    // Existing status workflow & private notes remain intact
    const statusRes = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'UNDER_REVIEW' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.application.status).toBe('UNDER_REVIEW');

    const noteRes = await request(app)
      .post(`/api/applications/${appId}/notes`)
      .set('Cookie', adminCookie)
      .send({ note: 'Strong IT background and relevant Node.js experience.' });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.note.admin_name).toBe(admin.name);

    // Unauthorized resume & document downloads blocked
    expect((await request(app).get(`/api/applications/${appId}/resume`)).status).toBe(401);
    expect((await request(app).get(`/api/applications/${appId}/document`)).status).toBe(401);

    // Authorized admin resume download returns exact bytes
    const dlResume = await request(app)
      .get(`/api/applications/${appId}/resume`)
      .set('Cookie', adminCookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dlResume.status).toBe(200);
    expect(dlResume.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(dlResume.body, SAMPLE_PDF)).toBe(0);

    // Authorized admin additional document download returns exact bytes
    const dlDoc = await request(app)
      .get(`/api/applications/${appId}/document`)
      .set('Cookie', adminCookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dlDoc.status).toBe(200);
    expect(Buffer.compare(dlDoc.body, SAMPLE_DOCX)).toBe(0);
  });

  it('allows a fresher/student general application with zero experience and no current company, designation, or CTC', async () => {
    const fresherRes = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(),
    ).attach('resume', SAMPLE_PDF, { filename: 'rohan_fresher.pdf', contentType: 'application/pdf' });

    expect(fresherRes.status).toBe(201);
    const appId = fresherRes.body.data.applicationId;

    const detail = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Cookie', adminCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data.application).toMatchObject({
      job_id: null,
      full_name: 'Rohan Kulkarni',
      total_experience: 0,
      relevant_experience: 0,
      current_employment_status: 'STUDENT',
      current_company: null,
      current_designation: null,
      current_ctc: null,
      expected_ctc: 600000,
      notice_period: 'IMMEDIATE',
      skills: ['JavaScript', 'Node.js', 'SQL'],
      privacy_consent: true,
    });
  });

  it('validates missing fields, invalid email/phone/URLs, negative experience, invalid skills, missing/false privacy consent, invalid/oversized resumes, and unpublished jobs with zero orphan files', async () => {
    const filesBefore = (await listStoredResumes()).length;

    // 1. Missing required fields
    const missingFields = await request(app)
      .post('/api/applications')
      .field('full_name', 'Incomplete Candidate')
      .attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(missingFields.status).toBe(400);

    // 2. Invalid email
    const badEmail = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      email: 'not-an-email',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(badEmail.status).toBe(400);

    // 3. Invalid phone (< 10 digits)
    const badPhone = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      phone: '12345',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(badPhone.status).toBe(400);

    // 4. Negative experience
    const negExp = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      total_experience: '-1',
      relevant_experience: '-1',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(negExp.status).toBe(400);

    // 5. Relevant experience exceeding total experience
    const invRelExp = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      total_experience: '1',
      relevant_experience: '3',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(invRelExp.status).toBe(400);

    // 6. Invalid skills (empty JSON array)
    const emptySkills = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      skills: '[]',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(emptySkills.status).toBe(400);

    // 7. Invalid URL
    const badUrl = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      linkedin_url: 'javascript:alert(1)',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(badUrl.status).toBe(400);

    // 8. Missing or false privacy_consent
    const falseConsent = await applyFields(request(app).post('/api/applications'), {
      ...buildFresherFields(publishedJobId),
      privacy_consent: 'false',
    }).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(falseConsent.status).toBe(400);

    const fieldsWithoutConsent = buildFresherFields(publishedJobId);
    delete fieldsWithoutConsent.privacy_consent;
    const missingConsent = await applyFields(
      request(app).post('/api/applications'),
      fieldsWithoutConsent,
    ).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(missingConsent.status).toBe(400);

    // 9. Invalid resume type (.exe) & spoofed magic bytes
    const badExt = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(publishedJobId),
    ).attach('resume', Buffer.from('MZ...'), {
      filename: 'virus.exe',
      contentType: 'application/octet-stream',
    });
    expect(badExt.status).toBe(400);

    const spoofedPdf = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(publishedJobId),
    ).attach('resume', Buffer.from('<html>not a pdf</html>'), {
      filename: 'fake.pdf',
      contentType: 'application/pdf',
    });
    expect(spoofedPdf.status).toBe(400);

    // 10. Oversized resume (> 5 MB)
    const oversized = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(publishedJobId),
    ).attach('resume', Buffer.alloc(env.storage.maxResumeSizeBytes + 512, 0x25), {
      filename: 'huge.pdf',
      contentType: 'application/pdf',
    });
    expect(oversized.status).toBe(413);

    // 11. Unpublished (DRAFT) job
    const draftApp = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(draftJobId),
    ).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(draftApp.status).toBe(400);

    // 12. Nonexistent job
    const missingJobApp = await applyFields(
      request(app).post('/api/applications'),
      buildFresherFields(99999),
    ).attach('resume', SAMPLE_PDF, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(missingJobApp.status).toBe(404);

    // Verify zero orphaned files left on disk
    await new Promise((r) => setTimeout(r, 80));
    expect((await listStoredResumes()).length).toBe(filesBefore);
  });
});

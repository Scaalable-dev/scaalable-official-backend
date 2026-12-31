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

const SAMPLE_DRIVE_CV_SHARE =
  'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing';
const SAMPLE_DRIVE_CV_CANONICAL =
  'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view';
const SAMPLE_DRIVE_FOLDER_SHARE =
  'https://drive.google.com/drive/folders/1ZyXwVuTsRqPoNmLkJiHgFeDcBa654321?usp=drive_link';
const SAMPLE_DRIVE_FOLDER_CANONICAL =
  'https://drive.google.com/drive/folders/1ZyXwVuTsRqPoNmLkJiHgFeDcBa654321';
const SAMPLE_DOCS_CV =
  'https://docs.google.com/document/d/1DocAbCdEfGhIjKlMnOpQrStUvWxYz789/edit?usp=sharing';
const SAMPLE_DOCS_CV_CANONICAL =
  'https://docs.google.com/document/d/1DocAbCdEfGhIjKlMnOpQrStUvWxYz789/view';

const buildExperiencedPayload = (jobId) => ({
  ...(jobId !== undefined ? { job_id: jobId } : {}),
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
  resume_url: SAMPLE_DRIVE_CV_SHARE,
  additional_document_url: SAMPLE_DRIVE_FOLDER_SHARE,
  cover_letter: 'Excited about contributing to your backend engineering team.',
  privacy_consent: true,
});

const buildFresherPayload = (jobId) => ({
  ...(jobId !== undefined ? { job_id: jobId } : {}),
  full_name: 'Rohan Kulkarni',
  email: 'rohan.fresher@example.com',
  phone: '9876501234',
  current_location: 'Pune, India',
  total_experience: 0,
  relevant_experience: 0,
  current_employment_status: 'STUDENT',
  expected_ctc: 600000,
  notice_period: 'IMMEDIATE',
  highest_qualification: 'B.E.',
  specialization: 'Information Technology',
  college_name: 'Pune Institute of Computer Technology',
  graduation_year: 2026,
  cgpa_or_percentage: '86%',
  skills: ['JavaScript', 'Node.js', 'SQL'],
  resume_url: SAMPLE_DOCS_CV,
  privacy_consent: true,
});

describe('Enhanced Candidate Application Management Module (Google Drive CV URL)', () => {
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

  it('submits an experienced application with public Google Drive CV & folder URLs, canonicalizes them, and exposes them to admin', async () => {
    const submitRes = await request(app)
      .post('/api/applications')
      .send(buildExperiencedPayload(publishedJobId));

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.success).toBe(true);
    expect(submitRes.body.message).toBe('Application submitted successfully');
    expect(submitRes.body.data).toEqual({
      applicationId: expect.any(Number),
      status: 'PENDING',
    });

    const appId = submitRes.body.data.applicationId;

    const detailRes = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Cookie', adminCookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.application).toMatchObject({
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
      has_resume: true,
      resume_url: SAMPLE_DRIVE_CV_CANONICAL,
      has_additional_document: true,
      additional_document_url: SAMPLE_DRIVE_FOLDER_CANONICAL,
      cover_letter: 'Excited about contributing to your backend engineering team.',
      privacy_consent: true,
      status: 'PENDING',
    });

    const listRes = await request(app)
      .get('/api/applications?search=alice&current_employment_status=EMPLOYED&notice_period=30_DAYS')
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.applications).toHaveLength(1);
    expect(listRes.body.data.applications[0].resume_url).toBe(SAMPLE_DRIVE_CV_CANONICAL);

    // Status transition & notes remain intact
    const statusRes = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'UNDER_REVIEW' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.application.status).toBe('UNDER_REVIEW');

    const noteRes = await request(app)
      .post(`/api/applications/${appId}/notes`)
      .set('Cookie', adminCookie)
      .send({ note: 'Reviewed CV on Google Drive; strong Node.js background.' });
    expect(noteRes.status).toBe(201);
    expect(noteRes.body.data.note.admin_name).toBe(admin.name);

    // Removed legacy local file download routes return 404
    expect((await request(app).get(`/api/applications/${appId}/resume`).set('Cookie', adminCookie)).status).toBe(404);
    expect((await request(app).get(`/api/applications/${appId}/document`).set('Cookie', adminCookie)).status).toBe(404);
  });

  it('allows a fresher general application with a canonicalized Google Docs CV URL and drive open/uc URLs', async () => {
    const fresherRes = await request(app)
      .post('/api/applications')
      .send(buildFresherPayload());

    expect(fresherRes.status).toBe(201);
    const appId = fresherRes.body.data.applicationId;

    const detail = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Cookie', adminCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data.application).toMatchObject({
      job_id: null,
      full_name: 'Rohan Kulkarni',
      resume_url: SAMPLE_DOCS_CV_CANONICAL,
      additional_document_url: null,
      has_additional_document: false,
      total_experience: 0,
      relevant_experience: 0,
      current_employment_status: 'STUDENT',
      privacy_consent: true,
    });

    // open?id=... format also normalizes cleanly
    const openUrlRes = await request(app)
      .post('/api/applications')
      .send({
        ...buildFresherPayload(publishedJobId),
        email: 'openlink@example.com',
        resume_url: 'https://drive.google.com/open?id=1OpenFormatFileId123456',
      });
    expect(openUrlRes.status).toBe(201);
    const openDetail = await request(app)
      .get(`/api/applications/${openUrlRes.body.data.applicationId}`)
      .set('Cookie', adminCookie);
    expect(openDetail.body.data.application.resume_url).toBe(
      'https://drive.google.com/file/d/1OpenFormatFileId123456/view',
    );
  });

  it('rejects missing, non-HTTPS, non-Google-Drive, folder CV URLs, malformed fields, and unpublished jobs', async () => {
    // Missing resume_url
    const noCv = buildFresherPayload(publishedJobId);
    delete noCv.resume_url;
    expect((await request(app).post('/api/applications').send(noCv)).status).toBe(400);

    // Non-Drive URL
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({ ...buildFresherPayload(publishedJobId), resume_url: 'https://evil.com/cv.pdf' })
      ).status,
    ).toBe(400);

    // Substring spoofing attack
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({
            ...buildFresherPayload(publishedJobId),
            resume_url: 'https://drive.google.com.evil.com/file/d/1AbCdEfGhIjKlMnOp/view',
          })
      ).status,
    ).toBe(400);

    // Plain http:// rejected
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({
            ...buildFresherPayload(publishedJobId),
            resume_url: 'http://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view',
          })
      ).status,
    ).toBe(400);

    // Folder URL rejected for primary resume_url
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({ ...buildFresherPayload(publishedJobId), resume_url: SAMPLE_DRIVE_FOLDER_SHARE })
      ).status,
    ).toBe(400);

    // Bad additional_document_url rejected
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({
            ...buildFresherPayload(publishedJobId),
            additional_document_url: 'https://dropbox.com/s/not-google-drive',
          })
      ).status,
    ).toBe(400);

    // Relevant experience > total experience
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({ ...buildFresherPayload(publishedJobId), total_experience: 1, relevant_experience: 3 })
      ).status,
    ).toBe(400);

    // Missing/false privacy consent
    expect(
      (
        await request(app)
          .post('/api/applications')
          .send({ ...buildFresherPayload(publishedJobId), privacy_consent: false })
      ).status,
    ).toBe(400);

    // Draft & nonexistent jobs
    expect((await request(app).post('/api/applications').send(buildFresherPayload(draftJobId))).status).toBe(400);
    expect((await request(app).post('/api/applications').send(buildFresherPayload(99999))).status).toBe(404);
  });
});

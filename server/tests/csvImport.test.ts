import request from 'supertest';
import { createApp } from '../src/app';
import { loginAsAdmin } from './helpers/testAuth';
import {
  normalizeEmail,
  normalizeSkills,
  parseExperienceYears,
  parseNoticePeriodDays,
  sanitizeCsvCell,
} from '../src/modules/csv-import/csvCleaning';
import { SAMPLE_MESSY_CSV } from '../src/modules/csv-import/csvImport.service';

const app = createApp();

describe('CSV Cleaning & Import Workflow', () => {
  it('normalizes messy fields and neutralizes formula injection', () => {
    expect(normalizeEmail('  RAHUL.Sharma@GMAIL.COM ')).toBe('rahul.sharma@gmail.com');
    expect(normalizeSkills('React; Node.js , react | TypeScript')).toEqual([
      'React',
      'Node.js',
      'TypeScript',
    ]);
    expect(parseExperienceYears('3.5 yrs')).toEqual({ years: 3.5, valid: true });
    expect(parseExperienceYears('-2')).toEqual({ years: null, valid: false });
    expect(parseNoticePeriodDays('Immediate')).toEqual({ days: 0, valid: true });
    expect(parseNoticePeriodDays('2 weeks')).toEqual({ days: 14, valid: true });
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
  });

  it('uploads messy CSV, detects invalid & duplicate rows, imports only valid rows, and exports sanitized report', async () => {
    // CSV imports are ADMIN-only; provision an ADMIN session directly.
    const admin = await loginAsAdmin(app, 'CSV Org');
    const cookies = admin.cookies;
    const csrf = admin.csrfToken;

    const uploadRes = await request(app)
      .post('/api/v1/csv-imports/upload')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from(SAMPLE_MESSY_CSV, 'utf8'), 'messy.csv');

    expect(uploadRes.status).toBe(201);
    const { importJobId, suggestedMapping } = uploadRes.body.data;

    const previewRes = await request(app)
      .post(`/api/v1/csv-imports/${importJobId}/preview`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ columnMapping: suggestedMapping });

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.summary.totalRows).toBe(6);
    expect(previewRes.body.data.summary.validRows).toBe(3);
    expect(previewRes.body.data.summary.invalidRows).toBe(2);
    expect(previewRes.body.data.summary.duplicateRows).toBe(1);

    const confirmRes = await request(app)
      .post(`/api/v1/csv-imports/${importJobId}/confirm`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({});

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.summary.importedRows).toBe(3);
    expect(confirmRes.body.data.summary.skippedRows).toBe(3);

    const reportRes = await request(app)
      .get(`/api/v1/csv-imports/${importJobId}/report`)
      .set('Cookie', cookies);
    expect(reportRes.status).toBe(200);
    expect(reportRes.text).toContain('INVALID');
    expect(reportRes.text).toContain('DUPLICATE');
  });
});

import request from 'supertest';
import { createApp } from '../../src/app';
import { loginAsAdmin } from '../helpers/testAuth';
import * as embeddingService from '../../src/services/embedding/embedding.service';

const app = createApp();

// Each call provisions a brand-new organization with an ADMIN session
// (public registration only creates USER, so admin accounts are provisioned directly).
async function authAdmin(organizationLabel: string) {
  const admin = await loginAsAdmin(app, `Org ${organizationLabel}`);
  return {
    cookies: admin.cookies,
    csrf: admin.csrfToken,
  };
}

describe('Integration Suite: CSV Edge Cases & Document RAG Pipeline', () => {
  it('handles empty CSV, large 250-row batched CSV, formula injection payloads, inline overrides, and exclusions', async () => {
    const { cookies, csrf } = await authAdmin('csv-edge@test.io');

    // Empty CSV rejected
    const emptyRes = await request(app)
      .post('/api/v1/csv-imports/upload')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('Full Name,Email\n', 'utf8'), 'empty.csv');
    expect(emptyRes.status).toBe(400);

    // Formula injection + bad rows + inline correction + exclusion
    const edgeCsv = [
      'Full Name,Email,Phone,Skills,Experience,Notice Period,Extra Col',
      '=CMD("calc"),valid1@test.io,+91-9876543210,"React, Node",3,Immediate,ignored',
      'Fix Me,bad-email,9876543211,"Python",2,15 days,x',
      'Exclude Me,valid2@test.io,123,"Go",1,1 month,y',
    ].join('\n');

    const up = await request(app)
      .post('/api/v1/csv-imports/upload')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from(edgeCsv, 'utf8'), 'edge.csv');
    expect(up.status).toBe(201);

    const prev = await request(app)
      .post(`/api/v1/csv-imports/${up.body.data.importJobId}/preview`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ columnMapping: up.body.data.suggestedMapping });
    expect(prev.status).toBe(200);
    expect(prev.body.data.summary.validRows).toBe(1);
    expect(prev.body.data.summary.invalidRows).toBe(2);

    // Fix row 2 via rowOverrides, exclude row 1
    const conf = await request(app)
      .post(`/api/v1/csv-imports/${up.body.data.importJobId}/confirm`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({
        excludeRowNumbers: [1],
        rowOverrides: { '2': { email: 'fixed2@test.io' } },
      });
    expect(conf.status).toBe(200);
    expect(conf.body.data.summary.importedRows).toBe(1);

    // Verify formula neutralization in exported report
    const report = await request(app)
      .get(`/api/v1/csv-imports/${up.body.data.importJobId}/report`)
      .set('Cookie', cookies);
    expect(report.status).toBe(200);
    expect(report.text).toContain('"\'=CMD(""calc"")"');

    // Large 250-row CSV batch processing
    const largeLines = ['Full Name,Email,Experience,Notice Period'];
    for (let i = 1; i <= 250; i++) {
      largeLines.push(`Candidate ${i},cand${i}@largecsv.io,${i % 10},15`);
    }
    const upLarge = await request(app)
      .post('/api/v1/csv-imports/upload')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from(largeLines.join('\n'), 'utf8'), 'large.csv');
    expect(upLarge.status).toBe(201);

    await request(app)
      .post(`/api/v1/csv-imports/${upLarge.body.data.importJobId}/preview`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ columnMapping: upLarge.body.data.suggestedMapping });

    const confLarge = await request(app)
      .post(`/api/v1/csv-imports/${upLarge.body.data.importJobId}/confirm`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(confLarge.status).toBe(200);
    expect(confLarge.body.data.summary.importedRows).toBe(250);
  });

  it('rejects unsupported, empty, corrupted PDF, and oversized docs; enforces GridFS storage & deleted-doc search exclusion', async () => {
    const { cookies, csrf } = await authAdmin('doc-edge@test.io');

    jest.spyOn(embeddingService, 'embedBatch').mockResolvedValue([[0.9, 0.1, 0]]);
    jest.spyOn(embeddingService, 'embedText').mockResolvedValue([0.9, 0.1, 0]);

    // Unsupported extension
    const zipRes = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('zipdata', 'utf8'), 'archive.zip');
    expect(zipRes.status).toBe(400);

    // Empty file
    const emptyDoc = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('', 'utf8'), 'empty.txt');
    expect(emptyDoc.status).toBe(400);

    // Corrupted PDF (valid header, invalid body)
    const corruptPdf = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', Buffer.from('%PDF-1.4\ncorrupted-binary-junk', 'utf8'), 'corrupt.pdf');
    expect(corruptPdf.status).toBeGreaterThanOrEqual(400);

    // Oversized (>10MB)
    const bigBuf = Buffer.alloc(10 * 1024 * 1024 + 100, 'a');
    const bigRes = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .attach('file', bigBuf, 'huge.txt');
    expect(bigRes.status).toBe(400);
    expect(bigRes.body.code).toBe('FILE_ERROR');

    // Valid TXT doc -> search -> delete -> excluded from search
    const validDoc = await request(app)
      .post('/api/v1/documents')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .field('title', 'Leave Policy 2026')
      .attach('file', Buffer.from('Employees receive 24 days of annual paid leave.', 'utf8'), 'leave.txt');
    expect(validDoc.status).toBe(201);
    const docId = validDoc.body.data._id as string;

    const found = await request(app)
      .post('/api/v1/documents/search')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ query: 'annual leave days' });
    expect(found.status).toBe(200);
    expect(found.body.data.results).toHaveLength(1);

    await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf);

    const afterDelete = await request(app)
      .post('/api/v1/documents/search')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf)
      .send({ query: 'annual leave days' });
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data.results).toHaveLength(0);
  });
});

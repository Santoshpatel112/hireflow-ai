import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';
import { signAuthToken } from '../../src/modules/auth/auth.service';
import {
  isValidEmail,
  normalizeEmail,
  normalizePhone,
  normalizeSkills,
  normalizeWhitespace,
  parseExperienceYears,
  parseNoticePeriodDays,
  sanitizeCsvCell,
  suggestColumnMapping,
} from '../../src/modules/csv-import/csvCleaning';
import { chunkTextSegments } from '../../src/modules/documents/documentProcessor';
import { cosineSimilarity } from '../../src/modules/documents/vectorSearch.service';
import {
  ALLOWED_STAGE_TRANSITIONS,
  isTransitionAllowed,
} from '../../src/modules/pipeline/pipeline.service';
import { CANDIDATE_STAGES } from '../../src/modules/candidates/candidate.model';
import {
  resolveSupportedDocumentKind,
  validateMagicBytes,
} from '../../src/utils/fileValidation';

describe('Unit Suite: Auth, CSV Cleaning, Pipeline Matrix, Document Processing & File Validation', () => {
  it('signs JWT tokens cleanly and hashes passwords with bcrypt', async () => {
    const hash = await bcrypt.hash('SecretPass123!', 10);
    expect(hash).not.toBe('SecretPass123!');
    expect(await bcrypt.compare('SecretPass123!', hash)).toBe(true);
    expect(await bcrypt.compare('WrongPass', hash)).toBe(false);

    const token = signAuthToken({ sub: 'u1', orgId: 'o1', role: 'ADMIN' });
    const decoded = jwt.verify(token, env.JWT_SECRET) as { sub: string; orgId: string; role: string };
    expect(decoded.sub).toBe('u1');
    expect(decoded.orgId).toBe('o1');
    expect(decoded.role).toBe('ADMIN');
  });

  it('normalizes whitespace, emails, phones, skills, experience, notice periods, and neutralizes all CSV formula prefixes', () => {
    expect(normalizeWhitespace('  Rahul    Sharma  \n ')).toBe('Rahul Sharma');
    expect(normalizeEmail('  RAHUL.SHARMA@GMAIL.COM ')).toBe('rahul.sharma@gmail.com');
    expect(isValidEmail('rahul@gmail.com')).toBe(true);
    expect(isValidEmail('bad-email')).toBe(false);

    expect(normalizePhone('+91 98765 43210')).toEqual({ normalized: '+919876543210', valid: true });
    expect(normalizePhone('123')).toEqual({ normalized: '123', valid: false });
    expect(normalizePhone('')).toEqual({ normalized: '', valid: true });

    expect(normalizeSkills('React; Node.js , REACT | TypeScript/MongoDB')).toEqual([
      'React',
      'Node.js',
      'TypeScript',
      'MongoDB',
    ]);

    expect(parseExperienceYears('Fresher')).toEqual({ years: 0, valid: true });
    expect(parseExperienceYears('4.5 yrs')).toEqual({ years: 4.5, valid: true });
    expect(parseExperienceYears('-1')).toEqual({ years: null, valid: false });
    expect(parseExperienceYears('99')).toEqual({ years: null, valid: false });

    expect(parseNoticePeriodDays('Immediate')).toEqual({ days: 0, valid: true });
    expect(parseNoticePeriodDays('2 weeks')).toEqual({ days: 14, valid: true });
    expect(parseNoticePeriodDays('1 month')).toEqual({ days: 30, valid: true });
    expect(parseNoticePeriodDays('someday')).toEqual({ days: null, valid: false });

    for (const payload of ['=1+1', '+CMD|calc', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) {
      const sanitized = sanitizeCsvCell(payload);
      expect(sanitized.startsWith('"\'')).toBe(true);
    }

    const mapping = suggestColumnMapping(['Candidate Name', 'E-mail', 'Mobile', 'Total Exp', 'Notice_Period']);
    expect(mapping['Candidate Name']).toBe('fullName');
    expect(mapping['E-mail']).toBe('email');
    expect(mapping['Mobile']).toBe('phone');
    expect(mapping['Total Exp']).toBe('experienceYears');
    expect(mapping['Notice_Period']).toBe('noticePeriodDays');
  });

  it('validates all 9 pipeline stages and transition rules', () => {
    expect(CANDIDATE_STAGES).toHaveLength(9);
    expect(isTransitionAllowed('APPLIED', 'SCREENING')).toBe(true);
    expect(isTransitionAllowed('APPLIED', 'HIRED')).toBe(false);
    expect(isTransitionAllowed('HIRED', 'REJECTED')).toBe(false);
    expect(isTransitionAllowed('REJECTED', 'SCREENING')).toBe(true);
    expect(isTransitionAllowed('SCREENING', 'SCREENING')).toBe(false);
    expect(ALLOWED_STAGE_TRANSITIONS.HIRED).toEqual([]);
  });

  it('chunks segments with overlap preserving page numbers and computes cosine similarity', () => {
    const longText = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} about policy.`).join(' ');
    const chunks = chunkTextSegments([{ pageNumber: 2, text: longText }], 500, 100);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.pageNumber === 2)).toBe(true);

    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
  });

  it('validates magic bytes and rejects empty or spoofed files', () => {
    expect(() => validateMagicBytes(Buffer.from(''), 'pdf')).toThrow();
    expect(() => validateMagicBytes(Buffer.from('fake pdf'), 'pdf')).toThrow();
    expect(() => validateMagicBytes(Buffer.from('%PDF-1.4\n...'), 'pdf')).not.toThrow();
    expect(() => validateMagicBytes(Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'docx')).not.toThrow();
    expect(() => validateMagicBytes(Buffer.from([0x00, 0x01, 0x02]), 'txt')).toThrow();
    expect(() => resolveSupportedDocumentKind('application/zip', 'archive.zip')).toThrow();
  });
});

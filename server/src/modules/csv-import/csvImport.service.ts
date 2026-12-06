import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';
import { AuthContext } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { validateMagicBytes } from '../../utils/fileValidation';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { CandidateModel } from '../candidates/candidate.model';
import { JobModel } from '../jobs/job.model';
import { createNotification } from '../notifications/notification.service';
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
} from './csvCleaning';
import { CsvImportJobModel, ICsvPreviewRow, ICsvRowError } from './csvImport.model';

export const CANDIDATE_TARGET_FIELDS = [
  'fullName',
  'email',
  'phone',
  'skills',
  'experienceYears',
  'currentCompany',
  'noticePeriodDays',
  'expectedSalary',
] as const;

export const SAMPLE_CLEAN_CSV = [
  'Full Name,Email,Phone,Skills,Experience,Current Company,Notice Period,Expected Salary',
  'Aarav Mehta,aarav.mehta@example.com,+91-9876543210,"React, TypeScript, Node.js",4.5,FinStack Labs,15 days,145000',
  'Neha Kapoor,neha.kapoor@example.com,+91-9811223344,"Python, FastAPI, MongoDB",3,CloudPulse,Immediate,125000',
  'Rohan Verma,rohan.verma@example.com,+1-415-555-0192,"React, Next.js, GraphQL",5,ByteGrid,1 month,160000',
].join('\n');

export const SAMPLE_MESSY_CSV = [
  'Candidate Name,E-mail ,Mobile,Tech Stack,Total Exp,Employer,Notice_Period,Expected CTC',
  '  Rahul   Sharma  ,  RAHUL.SHARMA@GMAIL.COM , +91 98765 43210 , "React; Node.js , TypeScript , react" , 3.5 yrs , TechNova Pvt Ltd , 15 days , 120000',
  'Ananya   Iyer , ananya.iyer@outlook.com , 9820011223 , "Java, Spring Boot, Kafka" , 6 years , FinCore , Immediate , 165000',
  'Missing Email Guy ,  , 9876500001 , "Python, Django" , 2 , StartupX , 2 weeks , 90000',
  'Bad Email Candidate , not-an-email , 123 , "React" , -5 , Unknown , someday , abc',
  'Rahul Sharma Duplicate , rahul.sharma@gmail.com , +91 98765 43210 , "React, Node.js" , 3.5 , TechNova , 15 days , 120000',
  '  Priya   Desai , priya.desai@example.com , +91-9988776655 , "Product Design | Figma | UX Research" , Fresher , DesignStudio , 1 month , 85000',
].join('\n');

const MAX_CSV_ROWS = 2000;

export async function uploadCsvFile(
  auth: AuthContext,
  file: Express.Multer.File,
) {
  if (!file.originalname.toLowerCase().endsWith('.csv') && file.mimetype !== 'text/csv') {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Please upload a valid .csv file');
  }

  validateMagicBytes(file.buffer, 'csv');

  const content = file.buffer.toString('utf8');
  let matrix: string[][];
  try {
    matrix = parse(content, {
      columns: false,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
      ltrim: true,
      rtrim: true,
      bom: true,
    }) as string[][];
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Unable to parse CSV syntax');
  }

  if (matrix.length < 2) {
    throw new AppError(400, 'VALIDATION_ERROR', 'CSV must include a header row and at least one data row');
  }

  const rawHeaders = (matrix[0] ?? []).map((h, idx) => normalizeWhitespace(h) || `Column_${idx + 1}`);
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new AppError(400, 'VALIDATION_ERROR', `CSV exceeds maximum limit of ${MAX_CSV_ROWS} rows`);
  }

  const rawRecords = dataRows.map((cells) => {
    const rec: Record<string, string> = {};
    rawHeaders.forEach((header, idx) => {
      rec[header] = cells[idx] ?? '';
    });
    return rec;
  });

  const suggestedMapping = suggestColumnMapping(rawHeaders);

  const importJob = await CsvImportJobModel.create({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    uploadedBy: new mongoose.Types.ObjectId(auth.userId),
    fileName: file.originalname,
    status: 'UPLOADED',
    headers: rawHeaders,
    rawRecords,
    columnMapping: suggestedMapping,
    summary: {
      totalRows: rawRecords.length,
      validRows: 0,
      invalidRows: 0,
      duplicateRows: 0,
      importedRows: 0,
      skippedRows: 0,
    },
  });

  return {
    importJobId: importJob._id.toString(),
    fileName: importJob.fileName,
    headers: rawHeaders,
    suggestedMapping,
    totalRows: rawRecords.length,
    sampleRawRows: rawRecords.slice(0, 5),
  };
}

function buildRowFromRaw(
  rowNumber: number,
  raw: Record<string, string>,
  columnMapping: Record<string, string>,
  existingEmails: Set<string>,
  seenInFile: Set<string>,
  override?: Partial<{
    fullName: string;
    email: string;
    phone: string;
    skills: string;
    experienceYears: string;
    currentCompany: string;
    noticePeriodDays: string;
    expectedSalary: string;
  }>,
): ICsvPreviewRow {
  const fieldValues: Record<string, string> = {};
  for (const [csvHeader, targetField] of Object.entries(columnMapping)) {
    if (targetField && raw[csvHeader] !== undefined) {
      fieldValues[targetField] = raw[csvHeader] ?? '';
    }
  }

  if (override) {
    for (const [k, v] of Object.entries(override)) {
      if (v !== undefined) {
        fieldValues[k] = v;
      }
    }
  }

  const reasons: string[] = [];
  const fullName = normalizeWhitespace(fieldValues.fullName);
  const email = normalizeEmail(fieldValues.email);
  const phoneResult = normalizePhone(fieldValues.phone);
  const skills = normalizeSkills(fieldValues.skills);
  const expResult = parseExperienceYears(fieldValues.experienceYears);
  const noticeResult = parseNoticePeriodDays(fieldValues.noticePeriodDays);
  const currentCompany = normalizeWhitespace(fieldValues.currentCompany);

  let expectedSalary: number | undefined;
  const rawSalary = normalizeWhitespace(fieldValues.expectedSalary);
  if (rawSalary) {
    const numericSalary = Number(rawSalary.replace(/[,$\s]/g, ''));
    if (!Number.isFinite(numericSalary) || numericSalary < 0) {
      reasons.push(`Invalid expected salary "${rawSalary}"`);
    } else {
      expectedSalary = numericSalary;
    }
  }

  if (!fullName || fullName.length < 2) {
    reasons.push('Missing or invalid full name');
  }
  if (!email) {
    reasons.push('Missing email address');
  } else if (!isValidEmail(email)) {
    reasons.push(`Invalid email format "${email}"`);
  }
  if (!phoneResult.valid) {
    reasons.push(`Invalid phone number "${fieldValues.phone ?? ''}"`);
  }
  if (!expResult.valid) {
    reasons.push(`Invalid experience "${fieldValues.experienceYears ?? ''}"`);
  }
  if (!noticeResult.valid) {
    reasons.push(`Invalid notice period "${fieldValues.noticePeriodDays ?? ''}"`);
  }

  let status: 'VALID' | 'INVALID' | 'DUPLICATE' = 'VALID';
  if (reasons.length > 0) {
    status = 'INVALID';
  } else if (existingEmails.has(email)) {
    status = 'DUPLICATE';
    reasons.push('Candidate with this email already exists in organization');
  } else if (seenInFile.has(email)) {
    status = 'DUPLICATE';
    reasons.push('Duplicate email within CSV file');
  }

  if (email && isValidEmail(email)) {
    seenInFile.add(email);
  }

  return {
    rowNumber,
    raw,
    normalized: {
      fullName,
      email,
      phone: phoneResult.normalized,
      skills,
      experienceYears: expResult.years,
      currentCompany,
      noticePeriodDays: noticeResult.days,
      expectedSalary,
      source: 'CSV_IMPORT',
    },
    status,
    reasons,
  };
}

export async function previewCsvImport(
  auth: AuthContext,
  importJobId: string,
  input: { columnMapping: Record<string, string>; assignedJobId?: string | null },
) {
  if (!mongoose.isValidObjectId(importJobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid CSV import job ID');
  }

  const job = await CsvImportJobModel.findOne({
    _id: new mongoose.Types.ObjectId(importJobId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'CSV import job not found');
  }

  let assignedJobObjectId: mongoose.Types.ObjectId | null = null;
  if (input.assignedJobId) {
    if (!mongoose.isValidObjectId(input.assignedJobId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid assigned job ID');
    }
    const targetJob = await JobModel.findOne({
      _id: new mongoose.Types.ObjectId(input.assignedJobId),
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    }).lean();
    if (!targetJob) {
      throw new AppError(404, 'NOT_FOUND', 'Assigned job not found');
    }
    assignedJobObjectId = targetJob._id;
  }

  const activeCandidates = await CandidateModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    isArchived: false,
  })
    .select('email')
    .lean();
  const existingEmails = new Set(activeCandidates.map((c) => c.email.toLowerCase()));
  const seenInFile = new Set<string>();

  const previewRows: ICsvPreviewRow[] = job.rawRecords.map((raw, idx) =>
    buildRowFromRaw(idx + 1, raw, input.columnMapping, existingEmails, seenInFile),
  );

  const validRows = previewRows.filter((r) => r.status === 'VALID').length;
  const invalidRows = previewRows.filter((r) => r.status === 'INVALID').length;
  const duplicateRows = previewRows.filter((r) => r.status === 'DUPLICATE').length;
  const rowErrors: ICsvRowError[] = previewRows
    .filter((r) => r.status !== 'VALID')
    .map((r) => ({
      rowNumber: r.rowNumber,
      email: r.normalized.email,
      status: r.status === 'DUPLICATE' ? 'DUPLICATE' : 'INVALID',
      reasons: r.reasons,
    }));

  job.columnMapping = input.columnMapping;
  job.assignedJobId = assignedJobObjectId;
  job.previewRows = previewRows;
  job.rowErrors = rowErrors;
  job.status = 'PREVIEWED';
  job.summary = {
    totalRows: previewRows.length,
    validRows,
    invalidRows,
    duplicateRows,
    importedRows: 0,
    skippedRows: 0,
  };
  await job.save();

  return {
    importJobId: job._id.toString(),
    fileName: job.fileName,
    status: job.status,
    summary: job.summary,
    previewRows,
    rowErrors,
  };
}

export async function confirmCsvImport(
  auth: AuthContext,
  importJobId: string,
  input: {
    excludeRowNumbers?: number[];
    rowOverrides?: Record<string, Record<string, string>>;
  },
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(importJobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid CSV import job ID');
  }

  const job = await CsvImportJobModel.findOne({
    _id: new mongoose.Types.ObjectId(importJobId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'CSV import job not found');
  }
  if (job.status === 'COMPLETED') {
    throw new AppError(409, 'CONFLICT_ERROR', 'This CSV import has already been completed');
  }

  const excludeSet = new Set(input.excludeRowNumbers ?? []);
  const overrides = input.rowOverrides ?? {};

  const activeCandidates = await CandidateModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    isArchived: false,
  })
    .select('email')
    .lean();
  const existingEmails = new Set(activeCandidates.map((c) => c.email.toLowerCase()));
  const seenInFile = new Set<string>();

  const evaluatedRows = job.rawRecords.map((raw, idx) => {
    const rowNumber = idx + 1;
    return buildRowFromRaw(
      rowNumber,
      raw,
      job.columnMapping,
      existingEmails,
      seenInFile,
      overrides[String(rowNumber)],
    );
  });

  const rowsToInsert = evaluatedRows.filter(
    (r) => r.status === 'VALID' && !excludeSet.has(r.rowNumber),
  );

  const BATCH_SIZE = 100;
  let importedCount = 0;

  for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
    const batch = rowsToInsert.slice(i, i + BATCH_SIZE);
    const docs = batch.map((row) => ({
      organizationId: new mongoose.Types.ObjectId(auth.organizationId),
      fullName: row.normalized.fullName,
      email: row.normalized.email,
      phone: row.normalized.phone,
      skills: row.normalized.skills,
      experienceYears: row.normalized.experienceYears ?? 0,
      currentCompany: row.normalized.currentCompany,
      expectedSalary: row.normalized.expectedSalary,
      noticePeriodDays: row.normalized.noticePeriodDays ?? 30,
      assignedJobId: job.assignedJobId ?? null,
      stage: 'APPLIED' as const,
      stageHistory: [
        {
          fromStage: null,
          toStage: 'APPLIED' as const,
          changedBy: new mongoose.Types.ObjectId(auth.userId),
          reason: `Imported via CSV (${job.fileName})`,
          changedAt: new Date(),
        },
      ],
      source: 'CSV_IMPORT' as const,
      createdBy: new mongoose.Types.ObjectId(auth.userId),
    }));

    const inserted = await CandidateModel.insertMany(docs, { ordered: false });
    importedCount += inserted.length;
  }

  const validRows = evaluatedRows.filter((r) => r.status === 'VALID').length;
  const invalidRows = evaluatedRows.filter((r) => r.status === 'INVALID').length;
  const duplicateRows = evaluatedRows.filter((r) => r.status === 'DUPLICATE').length;
  const skippedRows = evaluatedRows.length - importedCount;
  const rowErrors: ICsvRowError[] = evaluatedRows
    .filter((r) => r.status !== 'VALID')
    .map((r) => ({
      rowNumber: r.rowNumber,
      email: r.normalized.email,
      status: r.status === 'DUPLICATE' ? 'DUPLICATE' : 'INVALID',
      reasons: r.reasons,
    }));

  job.previewRows = evaluatedRows;
  job.rowErrors = rowErrors;
  job.status = 'COMPLETED';
  job.summary = {
    totalRows: evaluatedRows.length,
    validRows,
    invalidRows,
    duplicateRows,
    importedRows: importedCount,
    skippedRows,
  };
  await job.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'CSV_IMPORTED',
    entityType: 'CsvImportJob',
    entityId: job._id.toString(),
    newState: { fileName: job.fileName, summary: job.summary },
    requestId,
  });

  await createNotification({
    organizationId: auth.organizationId,
    userId: auth.userId,
    type: 'CSV_COMPLETED',
    title: 'CSV Import Completed',
    message: `Imported ${importedCount} of ${evaluatedRows.length} candidates from ${job.fileName}.`,
    entityType: 'CsvImportJob',
    entityId: job._id.toString(),
  });

  return {
    importJobId: job._id.toString(),
    fileName: job.fileName,
    status: job.status,
    summary: job.summary,
    rowErrors,
  };
}

export async function listCsvImportJobs(auth: AuthContext) {
  const items = await CsvImportJobModel.find({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .select('fileName status summary assignedJobId uploadedBy createdAt')
    .populate('uploadedBy', 'fullName email')
    .populate('assignedJobId', 'title')
    .lean();

  return items;
}

export async function exportCsvErrorReport(auth: AuthContext, importJobId: string): Promise<string> {
  if (!mongoose.isValidObjectId(importJobId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid import job ID');
  }

  const job = await CsvImportJobModel.findOne({
    _id: new mongoose.Types.ObjectId(importJobId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  }).lean();

  if (!job) {
    throw new AppError(404, 'NOT_FOUND', 'CSV import job not found');
  }

  const header = ['Row Number', 'Full Name', 'Email', 'Status', 'Reasons']
    .map(sanitizeCsvCell)
    .join(',');

  const lines = job.previewRows.map((row) =>
    [
      row.rowNumber,
      row.normalized.fullName,
      row.normalized.email,
      row.status,
      row.reasons.join('; '),
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );

  return [header, ...lines].join('\n');
}

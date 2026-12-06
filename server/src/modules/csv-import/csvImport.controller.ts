import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/errors';
import {
  confirmCsvImport,
  exportCsvErrorReport,
  listCsvImportJobs,
  previewCsvImport,
  SAMPLE_CLEAN_CSV,
  SAMPLE_MESSY_CSV,
  uploadCsvFile,
} from './csvImport.service';

export const previewSchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
  assignedJobId: z.string().trim().optional().nullable(),
});

export const confirmSchema = z.object({
  excludeRowNumbers: z.array(z.number().int().min(1)).optional(),
  rowOverrides: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});

export async function listImportsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await listCsvImportJobs(req.auth!);
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

export function downloadSampleCsvController(_req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="hireflow-sample-candidates.csv"');
  res.send(SAMPLE_CLEAN_CSV);
}

export function downloadMessySampleCsvController(_req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="hireflow-messy-candidates.csv"');
  res.send(SAMPLE_MESSY_CSV);
}

export async function uploadCsvController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'FILE_ERROR', 'CSV file is required');
    }
    const result = await uploadCsvFile(req.auth!, req.file);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
}

export async function previewCsvController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await previewCsvImport(req.auth!, String(req.params.id), req.body);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function confirmCsvController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await confirmCsvImport(
      req.auth!,
      String(req.params.id),
      req.body,
      req.requestId,
    );
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function exportCsvReportController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const csv = await exportCsvErrorReport(req.auth!, String(req.params.id));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="csv-import-report-${String(req.params.id)}.csv"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../utils/apiResponse';
import { AppError } from '../../utils/errors';
import { DOCUMENT_CATEGORIES } from './document.model';
import {
  deleteDocument,
  getDocumentDetails,
  getDocumentDownload,
  listDocuments,
  reindexDocument,
  uploadAndIndexDocument,
} from './document.service';
import { semanticSearchDocuments } from './vectorSearch.service';

export const searchDocumentsSchema = z.object({
  query: z.string().trim().min(2).max(500),
  topK: z.coerce.number().int().min(1).max(10).default(5),
  documentId: z.string().trim().optional(),
});

export async function listDocumentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await listDocuments(req.auth!);
    sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
}

export async function uploadDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'FILE_ERROR', 'Document file is required');
    }
    const categoryParsed = z
      .enum(DOCUMENT_CATEGORIES)
      .optional()
      .parse(req.body?.category || undefined);
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;

    const doc = await uploadAndIndexDocument(
      req.auth!,
      req.file,
      { title, category: categoryParsed },
      req.requestId,
    );
    sendSuccess(res, doc, 201);
  } catch (err) {
    next(err);
  }
}

export async function getDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const doc = await getDocumentDetails(req.auth!, String(req.params.id));
    sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

export async function downloadDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { stream, fileName, mimeType } = await getDocumentDownload(
      req.auth!,
      String(req.params.id),
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

export async function reindexDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const doc = await reindexDocument(req.auth!, String(req.params.id), req.requestId);
    sendSuccess(res, doc);
  } catch (err) {
    next(err);
  }
}

export async function deleteDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await deleteDocument(req.auth!, String(req.params.id), req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function searchDocumentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof searchDocumentsSchema>;
    const result = await semanticSearchDocuments({
      organizationId: req.auth!.organizationId,
      query: body.query,
      topK: body.topK,
      documentId: body.documentId,
    });
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

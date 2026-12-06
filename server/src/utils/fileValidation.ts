import { AppError } from './errors';

export function validateMagicBytes(
  buffer: Buffer,
  expectedType: 'pdf' | 'docx' | 'doc' | 'txt' | 'csv',
): void {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'FILE_ERROR', 'Uploaded file is empty');
  }

  if (expectedType === 'pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'File content does not match PDF signature');
    }
    return;
  }

  if (expectedType === 'docx') {
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isZip) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'File content does not match DOCX signature');
    }
    return;
  }

  if (expectedType === 'doc') {
    const isOle =
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1;
    if (!isOle) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'File content does not match DOC signature');
    }
    return;
  }

  // For TXT / CSV, reject binary null bytes in header sample
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0x00) {
      throw new AppError(400, 'INVALID_FILE_TYPE', 'Binary content is not allowed for text/CSV');
    }
  }
}

export function resolveSupportedDocumentKind(
  mimeType: string,
  originalName: string,
): 'pdf' | 'docx' | 'txt' {
  const lower = originalName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx')
  ) {
    return 'docx';
  }
  if (mimeType === 'text/plain' || lower.endsWith('.txt')) {
    return 'txt';
  }
  throw new AppError(400, 'INVALID_FILE_TYPE', 'Only PDF, DOCX, and TXT files are supported');
}

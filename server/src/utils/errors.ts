export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'PERMISSION_DENIED'
  | 'CSRF_ERROR'
  | 'NOT_FOUND'
  | 'DUPLICATE_RECORD'
  | 'INVALID_TRANSITION'
  | 'CONFLICT_ERROR'
  | 'EXPIRED_ACTION'
  | 'FILE_ERROR'
  | 'INVALID_FILE_TYPE'
  | 'RATE_LIMITED'
  | 'AI_RATE_LIMITED'
  | 'AI_UNAVAILABLE'
  | 'EMBEDDING_ERROR'
  | 'VECTOR_SEARCH_ERROR'
  | 'DATABASE_ERROR'
  | 'INTERNAL_ERROR';

export interface ErrorDetail {
  field?: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details: ErrorDetail[];

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details: ErrorDetail[] = [],
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

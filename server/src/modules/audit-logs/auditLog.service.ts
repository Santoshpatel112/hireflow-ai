import mongoose from 'mongoose';
import { AuditLogModel, IAuditLog } from './auditLog.model';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'apiKey',
  'secret',
  'GROQ_API_KEY',
]);

function sanitizeAuditPayload(
  obj: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!obj) return null;
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) {
      result[key] = '[REDACTED]';
    } else if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      result[key] = sanitizeAuditPayload(val as Record<string, unknown>);
    } else {
      result[key] = val;
    }
  }
  return result;
}

export interface RecordAuditInput {
  organizationId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  approvalId?: string | null;
  requestId?: string;
}

export async function recordAuditLog(input: RecordAuditInput): Promise<IAuditLog> {
  return AuditLogModel.create({
    organizationId: new mongoose.Types.ObjectId(input.organizationId),
    actorId: new mongoose.Types.ObjectId(input.actorId),
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    previousState: sanitizeAuditPayload(input.previousState),
    newState: sanitizeAuditPayload(input.newState),
    approvalId: input.approvalId ? new mongoose.Types.ObjectId(input.approvalId) : null,
    requestId: input.requestId,
  });
}

export interface AuditLogQuery {
  organizationId: string;
  action?: string;
  entityType?: string;
  actorId?: string;
  page: number;
  limit: number;
}

export async function listAuditLogs(query: AuditLogQuery) {
  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(query.organizationId),
  };
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.actorId && mongoose.isValidObjectId(query.actorId)) {
    filter.actorId = new mongoose.Types.ObjectId(query.actorId);
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .populate('actorId', 'fullName email role')
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

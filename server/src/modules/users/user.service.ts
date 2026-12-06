import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AuthContext, UserRole, UserStatus } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { UserModel } from './user.model';

export async function listOrgUsers(
  organizationId: string,
  page: number,
  limit: number,
  role?: UserRole,
) {
  const filter: Record<string, unknown> = {
    organizationId: new mongoose.Types.ObjectId(organizationId),
  };
  if (role) filter.role = role;

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    UserModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('fullName email role status lastLoginAt createdAt')
      .lean(),
    UserModel.countDocuments(filter),
  ]);

  return {
    items: items.map((u) => ({
      id: u._id.toString(),
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      status: u.status,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listHiringManagers(organizationId: string) {
  const users = await UserModel.find({
    organizationId: new mongoose.Types.ObjectId(organizationId),
    status: 'ACTIVE',
    role: { $in: ['ADMIN', 'RECRUITER', 'HIRING_MANAGER'] },
  })
    .select('fullName email role')
    .sort({ fullName: 1 })
    .lean();

  return users.map((u) => ({
    id: u._id.toString(),
    fullName: u.fullName,
    email: u.email,
    role: u.role,
  }));
}

export async function createOrgUser(
  auth: AuthContext,
  input: { fullName: string; email: string; password: string; role: UserRole },
  requestId?: string,
) {
  const existing = await UserModel.findOne({ email: input.email }).lean();
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RECORD', 'A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const created = await UserModel.create({
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
    fullName: input.fullName,
    email: input.email,
    passwordHash,
    role: input.role,
    status: 'ACTIVE',
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'USER_CREATED',
    entityType: 'User',
    entityId: created._id.toString(),
    newState: { email: created.email, role: created.role, status: created.status },
    requestId,
  });

  return {
    id: created._id.toString(),
    fullName: created.fullName,
    email: created.email,
    role: created.role,
    status: created.status,
    createdAt: created.createdAt,
  };
}

export async function updateOrgUser(
  auth: AuthContext,
  targetUserId: string,
  updates: { fullName?: string; role?: UserRole; status?: UserStatus },
  requestId?: string,
) {
  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid user ID');
  }

  const target = await UserModel.findOne({
    _id: new mongoose.Types.ObjectId(targetUserId),
    organizationId: new mongoose.Types.ObjectId(auth.organizationId),
  });

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  if (target._id.toString() === auth.userId) {
    if (updates.status === 'DISABLED') {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot disable your own account');
    }
    if (updates.role && updates.role !== 'ADMIN') {
      throw new AppError(400, 'VALIDATION_ERROR', 'You cannot demote your own admin role');
    }
  }

  const previousState = {
    fullName: target.fullName,
    role: target.role,
    status: target.status,
  };

  if (updates.fullName !== undefined) target.fullName = updates.fullName;
  if (updates.role !== undefined) target.role = updates.role;
  if (updates.status !== undefined) target.status = updates.status;

  await target.save();

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorId: auth.userId,
    action: 'USER_UPDATED',
    entityType: 'User',
    entityId: target._id.toString(),
    previousState,
    newState: { fullName: target.fullName, role: target.role, status: target.status },
    requestId,
  });

  return {
    id: target._id.toString(),
    fullName: target.fullName,
    email: target.email,
    role: target.role,
    status: target.status,
    createdAt: target.createdAt,
  };
}

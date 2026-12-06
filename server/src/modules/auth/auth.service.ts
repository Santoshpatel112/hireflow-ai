import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';
import { JwtTokenPayload } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { UserModel } from '../users/user.model';
import { LoginInput, RegisterInput } from './auth.validation';
import { OrganizationModel } from './organization.model';

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

export function signAuthToken(payload: JwtTokenPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export async function registerUser(input: RegisterInput, requestId?: string) {
  const existing = await UserModel.findOne({ email: input.email }).lean();
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RECORD', 'An account with this email already exists');
  }

  const org = await OrganizationModel.create({
    name: input.organizationName,
    slug: slugify(input.organizationName),
  });

  const passwordHash = await bcrypt.hash(input.password, 12);

  let user;
  try {
    user = await UserModel.create({
      organizationId: org._id,
      fullName: input.fullName,
      email: input.email,
      passwordHash,
      role: 'USER', // Public registration always creates USER accounts, never ADMIN
      status: 'ACTIVE',
      lastLoginAt: new Date(),
    });
  } catch (err) {
    await OrganizationModel.deleteOne({ _id: org._id });
    throw err;
  }

  await recordAuditLog({
    organizationId: org._id.toString(),
    actorId: user._id.toString(),
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: user._id.toString(),
    newState: { email: user.email, role: user.role, organizationName: org.name },
    requestId,
  });

  const token = signAuthToken({
    sub: user._id.toString(),
    orgId: org._id.toString(),
    role: user.role,
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      status: user.status,
      organizationId: org._id.toString(),
      organizationName: org.name,
    },
  };
}

export async function loginUser(input: LoginInput, requestId?: string) {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'AUTHENTICATION_ERROR', 'Invalid email or password');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'PERMISSION_DENIED', 'Your account has been disabled');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'AUTHENTICATION_ERROR', 'Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const org = await OrganizationModel.findById(user.organizationId).lean();
  if (!org) {
    throw new AppError(401, 'AUTHENTICATION_ERROR', 'Organization not found');
  }

  await recordAuditLog({
    organizationId: org._id.toString(),
    actorId: user._id.toString(),
    action: 'USER_LOGGED_IN',
    entityType: 'User',
    entityId: user._id.toString(),
    requestId,
  });

  const token = signAuthToken({
    sub: user._id.toString(),
    orgId: org._id.toString(),
    role: user.role,
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      status: user.status,
      organizationId: org._id.toString(),
      organizationName: org.name,
    },
  };
}

export async function getCurrentUserProfile(userId: string) {
  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const org = await OrganizationModel.findById(user.organizationId).lean();
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    status: user.status,
    organizationId: user.organizationId.toString(),
    organizationName: org?.name ?? 'Organization',
  };
}

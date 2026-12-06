import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';
import { JwtTokenPayload, normalizeRole } from '../../types/auth.types';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit-logs/auditLog.service';
import { UserModel } from '../users/user.model';
import { LoginInput, RegisterInput } from './auth.validation';
import { OrganizationModel } from './organization.model';

// Public applicant registrations are placed into a shared platform organization so
// that every applicant shares the same live job board instead of getting an empty
// isolated workspace.
export const DEFAULT_ORG_SLUG = 'defitex-talent';
const DEFAULT_ORG_NAME = 'Defitex Talent Solutions';

async function getOrCreatePlatformOrganization() {
  const existing = await OrganizationModel.findOne({ slug: DEFAULT_ORG_SLUG });
  if (existing) return existing;
  return OrganizationModel.create({
    name: DEFAULT_ORG_NAME,
    slug: DEFAULT_ORG_SLUG,
  });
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

  const org = await getOrCreatePlatformOrganization();
  const passwordHash = await bcrypt.hash(input.password, 12);

  const user = await UserModel.create({
    organizationId: org._id,
    fullName: input.fullName,
    email: input.email,
    passwordHash,
    role: 'USER', // Public registration always creates USER accounts, never ADMIN
    status: 'ACTIVE',
    lastLoginAt: new Date(),
  });

  await recordAuditLog({
    organizationId: org._id.toString(),
    actorId: user._id.toString(),
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: user._id.toString(),
    newState: { email: user.email, role: user.role },
    requestId,
  });

  const token = signAuthToken({
    sub: user._id.toString(),
    orgId: org._id.toString(),
    role: user.role,
  });

  return {
    token,
    user: toAuthUser(user, org.name),
  };
}

function toAuthUser(
  user: { _id: { toString(): string }; fullName: string; email: string; role: string; status: string; organizationId: { toString(): string } },
  organizationName: string,
) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: normalizeRole(user.role),
    status: user.status,
    organizationId: user.organizationId.toString(),
    organizationName,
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

  // Update the login timestamp with a targeted write instead of `user.save()`.
  // `save()` re-runs full Mongoose validation, which fails for legacy accounts whose
  // role predates the two-role enum (surface symptom: "Database validation failed").
  await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  const org = await OrganizationModel.findById(user.organizationId).lean();
  if (!org) {
    throw new AppError(401, 'AUTHENTICATION_ERROR', 'Organization not found');
  }

  const role = normalizeRole(user.role);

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
    role,
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role,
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
    role: normalizeRole(user.role),
    status: user.status,
    organizationId: user.organizationId.toString(),
    organizationName: org?.name ?? 'Organization',
  };
}

import bcrypt from 'bcryptjs';
import type { Application } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { OrganizationModel } from '../../src/modules/auth/organization.model';
import { UserModel } from '../../src/modules/users/user.model';
import { UserRole } from '../../src/types/auth.types';

let counter = 0;

export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@test.io`;
}

export async function createOrg(name = 'Test Org') {
  counter += 1;
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}-${counter}`;
  return OrganizationModel.create({ name, slug });
}

export async function createUser(params: {
  organizationId: mongoose.Types.ObjectId | string;
  fullName?: string;
  email?: string;
  password?: string;
  role?: UserRole;
}) {
  const password = params.password ?? 'Password123';
  const passwordHash = await bcrypt.hash(password, 10);
  const email = params.email ?? uniqueEmail();
  const user = await UserModel.create({
    organizationId: new mongoose.Types.ObjectId(params.organizationId),
    fullName: params.fullName ?? 'Test User',
    email,
    passwordHash,
    role: params.role ?? 'ADMIN',
    status: 'ACTIVE',
  });
  return { user, email, password };
}

export interface AuthSession {
  cookies: string[];
  csrfToken: string;
  userId: string;
  organizationId: string;
  email: string;
}

async function loginSession(
  app: Application,
  email: string,
  password: string,
  userId: string,
  organizationId: string,
): Promise<AuthSession> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  const cookies = (res.headers['set-cookie'] ?? []) as unknown as string[];
  const csrfToken = (res.body?.data?.csrfToken as string) ?? '';
  return { cookies, csrfToken, userId, organizationId, email };
}

/**
 * Creates a fresh organization with a user of the given role and returns an
 * authenticated session (cookies + CSRF token). Public registration always
 * creates USER, so administrative test accounts are provisioned directly.
 */
export async function loginAsRole(
  app: Application,
  role: UserRole,
  options: { organizationId?: string; organizationName?: string } = {},
): Promise<AuthSession> {
  let organizationId = options.organizationId;
  if (!organizationId) {
    const org = await createOrg(options.organizationName ?? `${role} Org`);
    organizationId = org._id.toString();
  }
  const { user, email, password } = await createUser({ organizationId, role });
  return loginSession(app, email, password, user._id.toString(), organizationId);
}

/** Creates an ADMIN session for a brand-new organization. */
export function loginAsAdmin(
  app: Application,
  organizationName = 'Admin Org',
): Promise<AuthSession> {
  return loginAsRole(app, 'ADMIN', { organizationName });
}

/** Creates an applicant (USER) session for a brand-new organization. */
export function loginAsApplicant(
  app: Application,
  organizationName = 'Applicant Org',
): Promise<AuthSession> {
  return loginAsRole(app, 'USER', { organizationName });
}

/** Adds an extra user of the given role to an existing organization and logs in. */
export async function addUserAndLogin(
  app: Application,
  organizationId: string,
  role: UserRole,
  fullName = 'Extra User',
): Promise<AuthSession> {
  const { user, email, password } = await createUser({ organizationId, role, fullName });
  return loginSession(app, email, password, user._id.toString(), organizationId);
}

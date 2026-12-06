// Two-role system: ADMIN (recruitment platform administrator) and USER (job applicant)
export const USER_ROLES = ['ADMIN', 'USER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: UserRole;
  email: string;
  fullName: string;
}

export interface JwtTokenPayload {
  sub: string;
  orgId: string;
  role: UserRole;
}

// Helper function to normalize legacy roles to new 2-role system
export function normalizeRole(role: string): UserRole {
  const normalized = role.toUpperCase();
  if (normalized === 'ADMIN') return 'ADMIN';
  // All other roles (RECRUITER, HIRING_MANAGER, VIEWER, etc.) become USER
  return 'USER';
}

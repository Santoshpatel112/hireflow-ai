export const USER_ROLES = ['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER'] as const;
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

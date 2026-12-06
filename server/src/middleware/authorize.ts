import { NextFunction, Request, Response } from 'express';
import { UserRole } from '../types/auth.types';
import { AppError } from '../utils/errors';

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'AUTHENTICATION_ERROR', 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(
        new AppError(
          403,
          'PERMISSION_DENIED',
          'You do not have permission to perform this action',
        ),
      );
      return;
    }
    next();
  };
}

import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { UserModel } from '../modules/users/user.model';
import { JwtTokenPayload, normalizeRole } from '../types/auth.types';
import { AppError } from '../utils/errors';

export const AUTH_COOKIE_NAME = 'access_token';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    if (!token) {
      throw new AppError(401, 'AUTHENTICATION_ERROR', 'Authentication required');
    }

    let decoded: JwtTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as JwtTokenPayload;
    } catch {
      throw new AppError(401, 'AUTHENTICATION_ERROR', 'Invalid or expired session');
    }

    const user = await UserModel.findById(decoded.sub)
      .select('_id organizationId role status email fullName')
      .lean();

    if (!user) {
      throw new AppError(401, 'AUTHENTICATION_ERROR', 'User account not found');
    }

    if (user.status !== 'ACTIVE') {
      throw new AppError(403, 'PERMISSION_DENIED', 'User account is disabled');
    }

    req.auth = {
      userId: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: normalizeRole(user.role),
      email: user.email,
      fullName: user.fullName,
    };

    next();
  } catch (err) {
    next(err);
  }
}

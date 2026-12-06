import { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { AUTH_COOKIE_NAME } from '../../middleware/authenticate';
import { CSRF_COOKIE_NAME, issueCsrfCookie } from '../../middleware/csrf';
import { sendSuccess } from '../../utils/apiResponse';
import { getCurrentUserProfile, loginUser, registerUser } from './auth.service';
import { LoginInput, RegisterInput } from './auth.validation';

function setAuthCookies(res: Response, token: string): string {
  const isProd = env.NODE_ENV === 'production';
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  });
  return issueCsrfCookie(res);
}

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await registerUser(req.body as RegisterInput, req.requestId);
    const csrfToken = setAuthCookies(res, result.token);
    sendSuccess(res, { user: result.user, csrfToken }, 201);
  } catch (err) {
    next(err);
  }
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await loginUser(req.body as LoginInput, req.requestId);
    const csrfToken = setAuthCookies(res, result.token);
    sendSuccess(res, { user: result.user, csrfToken });
  } catch (err) {
    next(err);
  }
}

export function logoutController(_req: Request, res: Response): void {
  const isProd = env.NODE_ENV === 'production';
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });
  sendSuccess(res, { loggedOut: true });
}

export async function meController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await getCurrentUserProfile(req.auth!.userId);
    const csrfToken = issueCsrfCookie(res);
    sendSuccess(res, { user, csrfToken });
  } catch (err) {
    next(err);
  }
}

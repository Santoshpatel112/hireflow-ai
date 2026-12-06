import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('Auth & RBAC API', () => {
  it('registers an organization admin, enforces CSRF, fetches /me, and logs out', async () => {
    const registerRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'Acme Talent',
        fullName: 'Priya Nair',
        email: 'priya@acme.io',
        password: 'Password123',
      });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.body.data.user.role).toBe('ADMIN');
    const cookies = registerRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    const csrfToken = registerRes.body.data.csrfToken as string;
    expect(csrfToken).toBeTruthy();

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookies);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('priya@acme.io');

    // Create viewer user without CSRF should fail 403
    const noCsrfRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', cookies)
      .send({
        fullName: 'Vikram Viewer',
        email: 'viewer@acme.io',
        password: 'Password123',
        role: 'VIEWER',
      });
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.code).toBe('CSRF_ERROR');

    // Create viewer user with CSRF succeeds
    const createViewerRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken)
      .send({
        fullName: 'Vikram Viewer',
        email: 'viewer@acme.io',
        password: 'Password123',
        role: 'VIEWER',
      });
    expect(createViewerRes.status).toBe(201);

    // Login as viewer and confirm viewer cannot access admin user list or create users
    const viewerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'viewer@acme.io', password: 'Password123' });
    expect(viewerLogin.status).toBe(200);
    const viewerCookies = viewerLogin.headers['set-cookie'] as unknown as string[];
    const viewerCsrf = viewerLogin.body.data.csrfToken as string;

    const forbiddenAdminList = await request(app)
      .get('/api/v1/users')
      .set('Cookie', viewerCookies);
    expect(forbiddenAdminList.status).toBe(403);
    expect(forbiddenAdminList.body.code).toBe('PERMISSION_DENIED');

    const forbiddenCreate = await request(app)
      .post('/api/v1/users')
      .set('Cookie', viewerCookies)
      .set('X-CSRF-Token', viewerCsrf)
      .send({
        fullName: 'Hack User',
        email: 'hack@acme.io',
        password: 'Password123',
        role: 'ADMIN',
      });
    expect(forbiddenCreate.status).toBe(403);

    // Logout clears cookie
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', viewerCookies)
      .set('X-CSRF-Token', viewerCsrf);
    expect(logoutRes.status).toBe(200);
  });
});

import request from 'supertest';
import { createApp } from '../src/app';
import { loginAsAdmin } from './helpers/testAuth';

const app = createApp();

describe('Auth & RBAC API', () => {
  it('registers an applicant (USER), enforces CSRF, fetches /me, and logs out', async () => {
    // Public registration ALWAYS creates a USER (applicant); it can never create an ADMIN.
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
    expect(registerRes.body.data.user.role).toBe('USER');
    const cookies = registerRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    const csrfToken = registerRes.body.data.csrfToken as string;
    expect(csrfToken).toBeTruthy();

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookies);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('priya@acme.io');

    // Administrative accounts are provisioned directly (registration cannot create an ADMIN).
    const admin = await loginAsAdmin(app, 'Acme Talent Admin Org');

    // Create user without CSRF should fail 403
    const noCsrfRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', admin.cookies)
      .send({
        fullName: 'Vikram User',
        email: 'vikram@acme.io',
        password: 'Password123',
        role: 'USER',
      });
    expect(noCsrfRes.status).toBe(403);
    expect(noCsrfRes.body.code).toBe('CSRF_ERROR');

    // Create USER with CSRF succeeds
    const createUserRes = await request(app)
      .post('/api/v1/users')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        fullName: 'Vikram User',
        email: 'vikram@acme.io',
        password: 'Password123',
        role: 'USER',
      });
    expect(createUserRes.status).toBe(201);

    // Login as the created USER and confirm a USER cannot access admin user management
    const userLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'vikram@acme.io', password: 'Password123' });
    expect(userLogin.status).toBe(200);
    const userCookies = userLogin.headers['set-cookie'] as unknown as string[];
    const userCsrf = userLogin.body.data.csrfToken as string;

    const forbiddenAdminList = await request(app)
      .get('/api/v1/users')
      .set('Cookie', userCookies);
    expect(forbiddenAdminList.status).toBe(403);
    expect(forbiddenAdminList.body.code).toBe('PERMISSION_DENIED');

    const forbiddenCreate = await request(app)
      .post('/api/v1/users')
      .set('Cookie', userCookies)
      .set('X-CSRF-Token', userCsrf)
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
      .set('Cookie', userCookies)
      .set('X-CSRF-Token', userCsrf);
    expect(logoutRes.status).toBe(200);
  });
});

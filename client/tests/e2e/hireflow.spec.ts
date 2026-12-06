import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCREENSHOTS_DIR = path.resolve(__dirname, '../../../docs/screenshots');

test.describe('HireFlow AI Complete Real-Stack E2E & Responsive Audit', () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  });

  test('executes full admin, recruiter, messy CSV, pipeline, audit log, viewer RBAC, and multi-viewport verification', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedApiResponses: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      // Ignore intentional 401/403/503 negative tests triggered explicitly
      if (res.status() >= 500 && !res.url().includes('/api/v1/ai/chat') && !res.url().includes('/api/v1/documents')) {
        failedApiResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    const ts = Date.now();
    const adminEmail = `admin-${ts}@hireflow.test`;
    const viewerEmail = `viewer-${ts}@hireflow.test`;

    // 1. Register Admin
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/register');
    await page.getByRole('button', { name: 'CSV Data Cleaning' }).click();
    await expect(page.getByText(/Normalize messy candidate spreadsheets/i)).toBeVisible();
    await page.getByRole('button', { name: 'Human Approvals' }).click();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '00-register-desktop.png'), fullPage: true });

    await page.getByPlaceholder('Defitex Talent Solutions').fill('Defitex E2E Corp');
    await page.getByPlaceholder('Priya Nair').fill('Priya E2E Admin');
    await page.getByPlaceholder('priya@company.com').fill(adminEmail);
    await page.getByPlaceholder('Minimum 8 chars with letter & number').fill('Password123');
    await page.getByRole('button', { name: /Create Workspace/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Welcome back, Priya')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-desktop.png'), fullPage: true });

    // 2. Settings: Create Viewer & Recruiter accounts, manage role/status, and verify Dark Mode toggle
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Add Member/i }).click();
    await page.getByPlaceholder('Arjun Kapoor').fill('Vikram Viewer');
    await page.getByPlaceholder('arjun@company.com').fill(viewerEmail);
    await page.getByPlaceholder('Min 8 characters').fill('Password123');
    await page.locator('dialog select').selectOption('VIEWER');
    await page.getByRole('button', { name: /Create User/i }).click();
    await expect(page.getByText('Vikram Viewer')).toBeVisible();

    const recruiterEmail = `recruiter-${ts}@hireflow.test`;
    await page.getByRole('button', { name: /Add Member/i }).click();
    await page.getByPlaceholder('Arjun Kapoor').fill('Meera Recruiter');
    await page.getByPlaceholder('arjun@company.com').fill(recruiterEmail);
    await page.getByPlaceholder('Min 8 characters').fill('Password123');
    await page.locator('dialog select').selectOption('RECRUITER');
    await page.getByRole('button', { name: /Create User/i }).click();
    await expect(page.getByText('Meera Recruiter')).toBeVisible();

    // Toggle theme Dark -> Light on Settings
    await page.getByRole('button', { name: /Enable Dark Mode/i }).click();
    await expect(page.getByText('Current Theme: Dark')).toBeVisible();
    await page.getByRole('button', { name: /Enable Light Mode/i }).click();
    await expect(page.getByText('Current Theme: Light')).toBeVisible();

    // 3. Jobs: Create, Edit, Search/Filter, View Detail, and Archive a temporary job
    await page.getByRole('link', { name: 'Jobs' }).click();
    await page.getByRole('button', { name: /Create Job/i }).click();
    await page.getByPlaceholder('Senior React Engineer').fill('Principal Full Stack Engineer');
    await page.getByPlaceholder('Engineering').fill('Engineering');
    await page.getByPlaceholder('Bengaluru / Remote').fill('Bengaluru / Remote');
    await page.getByPlaceholder('React, TypeScript, Node.js').fill('React, Node.js, TypeScript');
    await page
      .getByPlaceholder('Role responsibilities and expectations...')
      .fill('Lead HireFlow AI recruitment engineering.');
    await page.getByRole('button', { name: /^Create Job$/i }).last().click();
    await expect(page.getByText('Principal Full Stack Engineer')).toBeVisible();

    // Create & Archive temporary job
    await page.getByRole('button', { name: /Create Job/i }).click();
    await page.getByPlaceholder('Senior React Engineer').fill('Temp QA Contractor');
    await page.getByPlaceholder('Engineering').fill('QA');
    await page.getByPlaceholder('Bengaluru / Remote').fill('Remote');
    await page
      .getByPlaceholder('Role responsibilities and expectations...')
      .fill('Temporary contractor posting to verify archive confirmation.');
    await page.getByRole('button', { name: /^Create Job$/i }).last().click();
    await expect(page.getByText('Temp QA Contractor')).toBeVisible();

    await page.getByRole('button', { name: 'Archive Temp QA Contractor' }).click();
    await page.getByRole('button', { name: 'Archive Job', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Temp QA Contractor' })).not.toBeVisible();

    // Edit primary job & verify persistence across reload + Job Detail page
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByPlaceholder('Bengaluru / Remote').fill('Bengaluru / Hybrid');
    await page.getByRole('button', { name: /Save Changes/i }).click();
    await expect(page.getByText('Bengaluru / Hybrid')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Principal Full Stack Engineer')).toBeVisible();
    await expect(page.getByText('Bengaluru / Hybrid')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '02-jobs-page.png') });

    await page.getByRole('link', { name: 'Principal Full Stack Engineer' }).click();
    await expect(page).toHaveURL(/\/jobs\//);
    await expect(page.getByText('Stage Breakdown (0)')).toBeVisible();

    // 4. Candidates: Add candidate assigned to Job, Edit, Add Note, Upload Valid PDF Resume
    await page.getByRole('link', { name: 'Candidates' }).click();
    await page.getByRole('button', { name: /Add Candidate/i }).first().click();
    await page.getByPlaceholder('Rahul Sharma').fill('Rahul Sharma');
    await page.getByPlaceholder('rahul@example.com').fill(`rahul-${ts}@example.com`);
    await page.getByPlaceholder('TechNova').fill('Defitex Partner Labs');
    await page.getByPlaceholder('React, TypeScript, Node.js').fill('React, TypeScript, MongoDB');
    await page.locator('dialog select').first().selectOption({ label: 'Principal Full Stack Engineer' });
    await page.getByRole('button', { name: /^Add Candidate$/i }).last().click();
    await expect(page.getByText('Rahul Sharma')).toBeVisible();

    // Candidate Detail: Add note + Upload PDF resume stored in MongoDB GridFS
    await page.getByRole('link', { name: 'Rahul Sharma' }).click();
    await expect(page).toHaveURL(/\/candidates\//);
    await page.getByLabel('Add recruiter note').fill('Strong system design & Express/MongoDB skills.');
    await page.getByRole('button', { name: /^Add$/i }).click();
    await expect(page.getByText('Strong system design & Express/MongoDB skills.')).toBeVisible();

    const minimalPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'rahul-resume.pdf',
      mimeType: 'application/pdf',
      buffer: minimalPdf,
    });
    await expect(page.getByText('rahul-resume.pdf')).toBeVisible();

    // Verify invalid Candidate/Job detail URLs show graceful EmptyState (not infinite skeleton)
    await page.goto('/jobs/000000000000000000000000');
    await expect(page.getByText('Job posting not found')).toBeVisible();

    // 5. Messy CSV Import -> Map -> Preview -> Inline Fix + Exclude Row -> Confirm -> Verify Report CSV
    await page.getByRole('link', { name: 'CSV Imports' }).click();
    const messyCsv = [
      'Candidate Name,E-mail,Mobile,Tech Stack,Total Exp,Notice_Period',
      `  Sneha   Gupta , sneha-${ts}@example.com , +91 98765 43210 , "React; Node.js" , 4 yrs , Immediate`,
      `Broken Row , bad-email , 9876500001 , "Python" , 2 , 15 days`,
      `=SUM(1+1) Excluded , excluded-${ts}@example.com , 9876500002 , "Go" , 3 , 30 days`,
    ].join('\n');

    await page.locator('input[type="file"]').setInputFiles({
      name: 'messy-e2e.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(messyCsv, 'utf8'),
    });
    await expect(page.getByText(/Map Columns/i)).toBeVisible();
    await page.getByRole('button', { name: /Validate & Preview/i }).click();
    await expect(page.getByText('INVALID', { exact: true })).toBeVisible();

    // Fix invalid email on row 2 inline AND exclude row 3
    const emailInput = page.locator('tbody tr').nth(1).locator('input').nth(1);
    await emailInput.fill(`fixed-${ts}@example.com`);
    await page.locator('tbody tr').nth(2).locator('input[type="checkbox"]').check();

    await page.getByRole('button', { name: /Confirm & Import Valid Rows/i }).click();
    await expect(page.getByText(/Import Complete/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '03-csv-import-complete.png') });

    // Verify sanitized audit CSV report endpoint responds 200 and neutralizes formula injection
    const reportLink = await page
      .locator('a[href*="/report"]')
      .first()
      .getAttribute('href');
    expect(reportLink).toBeTruthy();
    const reportRes = await page.request.get(reportLink!);
    expect(reportRes.status()).toBe(200);
    const reportText = await reportRes.text();
    expect(reportText).toContain("'=SUM(1+1)");

    // 6. Pipeline stage transition (Applied -> Screening -> Shortlisted) + persistence across reload
    await page.getByRole('link', { name: 'Recruitment Pipeline' }).click();
    await page.getByRole('button', { name: 'Rahul Sharma', exact: true }).click();
    await page.getByRole('button', { name: /Move to Screening/i }).click();
    await expect(page.getByText(/Moved Rahul Sharma to Screening/i)).toBeVisible();
    await page.getByRole('button', { name: /Move to Shortlisted/i }).click();
    await expect(page.getByText(/Moved Rahul Sharma to Shortlisted/i)).toBeVisible();
    await page.getByRole('button', { name: 'Close candidate snapshot' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Rahul Sharma', exact: true })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '04-pipeline-kanban.png') });

    // 7. Global Search Topbar -> Find Rahul Sharma and inspect Notifications
    await page.getByLabel('Global search').fill('Rahul');
    await expect(page.getByText('Search Results')).toBeVisible();
    await page.locator('button', { hasText: 'Rahul Sharma' }).first().click();
    await expect(page).toHaveURL(/\/candidates\//);
    await expect(page.getByText(/Applied → Screening/i)).toBeVisible();

    await page.getByRole('button', { name: 'Open notifications' }).click();
    await expect(page.getByText('Mark all read')).toBeVisible();
    await page.getByRole('button', { name: 'Open notifications' }).click();

    // 8. Verify Dashboard metrics, rendered SVG bar charts, clickable KPIs, and AI Command Banner deep link
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByText('Total Jobs')).toBeVisible();
    // Ensure non-animated Recharts bars actually rendered SVG rectangles
    const renderedBars = await page.locator('.recharts-bar-rectangle path').count();
    expect(renderedBars).toBeGreaterThan(0);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '06-dashboard-populated.png'), fullPage: true });

    // Click interactive Shortlisted KPI card -> filters Candidates page to Shortlisted
    await page.getByRole('link', { name: /Shortlisted/i }).first().click();
    await expect(page).toHaveURL(/\/candidates\?stage=SHORTLISTED/);
    await expect(page.getByText('Rahul Sharma')).toBeVisible();

    // Return to Dashboard and click AI Command Banner quick prompt pill -> pre-populates AI Assistant
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await page.getByRole('button', { name: 'Who can join within 15 days?' }).click();
    await expect(page).toHaveURL(/\/ai-assistant/);
    await expect(page.getByLabel('Ask HireFlow AI Assistant')).toHaveValue('Who can join within 15 days?');
    await page.getByRole('button', { name: /^Send$/i }).click();
    await expect(page.getByRole('alert')).toContainText(/not configured/i);

    // 9. Action Approvals filter tabs & Audit Logs verification
    await page.getByRole('link', { name: 'Action Approvals' }).click();
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'Conflicts', exact: true }).click();
    await expect(page.getByText('No proposals in this view')).toBeVisible();

    await page.getByRole('link', { name: 'Audit Logs' }).click();
    await page.getByLabel('Filter by entity type').selectOption('Candidate');
    await expect(page.getByText('STAGE_CHANGED').first()).toBeVisible();
    await page.getByLabel('Filter by entity type').selectOption('CsvImportJob');
    await expect(page.getByText('CSV_IMPORTED').first()).toBeVisible();

    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByText('Total Jobs')).toBeVisible();

    // 10. Multi-viewport responsiveness audit (Laptop, Tablet, Mobile)
    for (const vp of [
      { name: 'laptop', width: 1280, height: 800 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(hasOverflow, `Horizontal overflow detected on ${vp.name}`).toBe(false);
      if (vp.name === 'mobile') {
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '05-dashboard-mobile.png') });
      }
    }

    // 11. Sign out and verify VIEWER RBAC enforcement (UI + Direct API bypass attempt)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: /Priya E2E Admin/i }).click();
    await page.getByRole('button', { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel(/Work Email/i).fill(viewerEmail);
    await page.getByLabel(/Password/i).fill('Password123');
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Viewer cannot see Audit Logs link and cannot navigate to /audit-logs (redirected to /dashboard)
    await expect(page.getByRole('link', { name: 'Audit Logs' })).not.toBeVisible();
    await page.goto('/audit-logs');
    await expect(page).toHaveURL(/\/dashboard/);

    // Direct API call by Viewer to create job must return 403
    const viewerBypassStatus = await page.evaluate(async () => {
      const csrfCookie = document.cookie
        .split('; ')
        .find((r) => r.startsWith('csrf_token='))
        ?.split('=')[1];
      const res = await fetch('/api/v1/jobs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': decodeURIComponent(csrfCookie || ''),
        },
        body: JSON.stringify({
          title: 'Viewer Bypass Attempt',
          department: 'Eng',
          description: 'Unauthorized creation attempt',
          experienceMin: 1,
          experienceMax: 3,
          location: 'Remote',
        }),
      });
      return res.status;
    });
    expect(viewerBypassStatus).toBe(403);

    expect(pageErrors).toEqual([]);
    expect(failedApiResponses).toEqual([]);
    // Allow expected browser network logs for unauthenticated /me (401), intentional 404 detail check, Viewer bypass test (403), and unconfigured Groq test (503)
    const unexpectedErrors = consoleErrors.filter(
      (e) =>
        !e.includes('401') &&
        !e.includes('403') &&
        !e.includes('404') &&
        !e.includes('503'),
    );
    expect(unexpectedErrors).toEqual([]);
  });
});

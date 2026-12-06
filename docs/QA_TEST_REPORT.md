# HireFlow AI — QA Test Execution Report

**Date:** 2026-12-06  
**Environment:** macOS (Apple Silicon), Node.js `v26.7.0`, MongoDB `v7.0.31`, Playwright Chromium `1.65.2`  
**Overall Automated Execution:** `typecheck`, `lint`, `build`, `test:unit`, `test:integration`, `test:security`, `test:ai`, `test:coverage`, `test:e2e`

---

## 1. Execution Summary

| Suite | Command | Suites / Files | Tests | Status | Notes |
|---|---|---|---|---|---|
| TypeScript Checks | `npm run typecheck` | Server + Client | — | **PASS** | 0 errors |
| ESLint Checks | `npm run lint` | Server + Client | — | **PASS** | 0 errors |
| Production Builds | `npm run build` | Server `tsc` + Client `vite` | — | **PASS** | Clean dist bundles |
| Backend Unit | `npm --prefix server run test:unit` | 1 suite | 5 | **PASS** | Auth, CSV cleaning, Pipeline matrix, Chunking, Magic bytes |
| Frontend Component | `npm --prefix client test` | 1 file | 6 | **PASS** | Vitest + React Testing Library |
| Backend Integration / API | `npm run test:integration` | 2 suites | 4 | **PASS** | Health, Auth, Jobs, Candidates, GridFS, CSV, Docs, Dashboard, Audit |
| Backend Security & HITL | `npm run test:security` | 2 suites | 4 | **PASS** | 2-role matrix, IDOR, CSRF, NoSQL injection, HITL conflicts |
| Backend AI Evaluation | `npm run test:ai` | 2 suites | 3 | **PASS** | Controlled tools, RAG citations, prompt injection, Groq error mapping (mocked SDK) |
| Full Server Jest Coverage | `npm --prefix server run test:coverage` | 11 suites | 21 | **PASS** | **73.12% Stmts / 51.04% Branches / 67.64% Funcs / 74.15% Lines** |
| Real-Stack Browser E2E | `npm run test:e2e` | 1 spec | 1 (multi-step) | **PASS** | Live `mongod` + Express + Vite + Playwright Chromium across 4 viewports |
| Live External Groq API | — | — | — | **BLOCKED** | `GROQ_API_KEY` not configured in environment |
| Live Uncached HF Download | — | — | — | **BLOCKED** | Outbound TLS `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` to `huggingface.co` |

---

## 2. Defects Found & Fixed During QA

| Defect ID | Severity | Symptom & Root Cause | Fix & Regression Verification |
|---|---|---|---|
| **DEF-01** | High | `Candidate` create/update schemas accepted arbitrary invalid phone strings (e.g., `"123"`). | Added strict 7–15 digit phone validation in `server/src/modules/candidates/candidate.validation.ts`. Verified via `apiContracts.test.ts`. |
| **DEF-02** | Medium | `updateJob` validated `experienceMax >= experienceMin` but skipped `salaryRange.max >= salaryRange.min`. | Added salary range check in `server/src/modules/jobs/job.service.ts`. Verified via `apiContracts.test.ts`. |
| **DEF-03** | High | E2E `mongod` child process froze after initial writes when 64KB `stdout` pipe filled without a consumer. | Updated `scripts/run-e2e.mjs` to pass `--quiet` and ignore `mongod` stdout + wait for TCP port readiness. |
| **DEF-04** | Medium | Mobile viewport (`390x844`) had slight horizontal overflow in top header bar due to fixed `w-44` search input + padding. | Adjusted `AppShell.tsx` mobile header spacing (`w-36 sm:w-72`, `overflow-x-hidden`). Verified 0 overflow on `1440x900`, `1280x800`, `768x1024`, `390x844` in Playwright. |

---

## 3. Feature Verification Ledger

| Test Group | Coverage & Evidence | Status |
|---|---|---|
| **ENV-01..05** | `GET /api/v1/health` returns `200`, `db: "connected"`, `vectorSearchMode`, `embeddingModel`. CORS & Helmet verified. | **PASS** |
| **AUTH-01..15** | Register, login, invalid pwd/email, missing fields, duplicate registration (`409`), logout, unauth `401`, invalid/expired JWT `401`, `HttpOnly` cookie, bcrypt verified, `/me` session restore on reload. | **PASS** |
| **JOB-01..14** | Create valid/invalid (title/salary/exp/status), read, search, filter, sort, pagination, update, archive, candidate association, MongoDB persistence across reload. | **PASS** |
| **CAND-01..18** | Create valid/invalid (name/email/phone/exp/notice), duplicate `409`, unassigned job, search, filter, pagination, update, GridFS resume upload/download, archive. | **PASS** |
| **PIPE-01..10** | All 9 stages, invalid transitions blocked (`400`), stage history + actor persisted across reload, counts match DB. | **PASS** |
| **CSV-01..17** | Empty CSV (`400`), messy headers, whitespace/email/skills/exp/notice normalization, 250-row batched insert, formula injection neutralization (`=+-@\t\r`), inline row override & exclude in Playwright E2E. | **PASS** |
| **DOC-01..11** | PDF/TXT upload, unsupported/empty/corrupted PDF/>10MB/spoofed PDF rejections, GridFS download, re-index, deleted doc exclusion from search. | **PASS** (with mocked embeddings) |
| **DOC-LIVE-EMB** | Live uncached `@huggingface/transformers` weight download from `huggingface.co`. | **BLOCKED** (host TLS proxy CA) |
| **GROQ-LIVE** | Live external call to `api.groq.com`. | **BLOCKED** (missing `GROQ_API_KEY`) |
| **DASH-01..12** | Live MongoDB aggregations update dynamically from `0` to `1` job / `3` candidates (`06-dashboard-populated.png`). | **PASS** |

---

## 4. Browser Evidence Screenshots
- [00-register-desktop.png](screenshots/00-register-desktop.png)
- [01-dashboard-desktop.png](screenshots/01-dashboard-desktop.png)
- [02-jobs-page.png](screenshots/02-jobs-page.png)
- [03-csv-import-complete.png](screenshots/03-csv-import-complete.png)
- [04-pipeline-kanban.png](screenshots/04-pipeline-kanban.png)
- [05-dashboard-mobile.png](screenshots/05-dashboard-mobile.png)
- [06-dashboard-populated.png](screenshots/06-dashboard-populated.png)

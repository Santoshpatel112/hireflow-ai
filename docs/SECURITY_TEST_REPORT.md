# HireFlow AI — Application Security Test Report

**Date:** 2026-12-06  
**Scope:** Authentication, RBAC (`ADMIN` and applicant `USER`), Multi-Tenant Isolation, IDOR, CSRF, NoSQL Injection, File Upload Security, CSV Formula Injection, and Human-in-the-Loop (HITL) Governance.

---

## 1. Role-Based Access Control (RBAC) Verification Matrix

| Endpoint / Action | `ADMIN` | `USER` (applicant) | Verified By |
|---|---|---|---|
| `GET/POST/PATCH /users` | Allowed | **403** | `securityAndHitl.test.ts` |
| `POST /jobs` | **201** | **403** | `securityAndHitl.test.ts` |
| `GET /candidates`, `GET /candidates/:id`, candidate resume | Allowed within organization | **403** | `securityAndHitl.test.ts` |
| `GET /documents/:id` and document download | Organization-scoped | **403** | `securityAndHitl.test.ts`, `documentsRag.test.ts` |
| Applicant application endpoints | Organization review endpoints | Own records only | `applications.test.ts` |
| Pipeline, CSV import, AI internal tools, and approvals | Allowed within organization | **403** | `securityAndHitl.test.ts`, `aiEvaluation.test.ts` |
| `GET /audit-logs` | Allowed within organization | **403** | `securityAndHitl.test.ts` |

---

## 2. Application Security & HITL Test Results

| Check | Attack / Edge Scenario Tested | Observed Outcome | Status |
|---|---|---|---|
| **CSRF Protection** | State-changing `POST /users` with valid session cookie but missing `X-CSRF-Token`. | Rejected `403 CSRF_ERROR`. | **PASS** |
| **Cross-Tenant IDOR** | Org B admin requests `GET /candidates/:id` or `POST /approvals/:id/approve` belonging to Org A. | Rejected `404 NOT_FOUND` (org filter enforced). | **PASS** |
| **Applicant candidate-data access** | An authenticated `USER` requests candidate listings, details, or a candidate resume. | Rejected `403 PERMISSION_DENIED`. | **PASS** |
| **Document IDOR** | An admin from another organization requests document metadata or download; an applicant requests metadata. | Rejected `404 NOT_FOUND` cross-organization and `403 PERMISSION_DENIED` for `USER`. | **PASS** |
| **NoSQL Operator Injection** | `POST /auth/login` with `{ email: { $ne: null }, password: { $gt: "" } }`. | Stripped by `sanitizeRequestMiddleware` + Zod -> `400 VALIDATION_ERROR`. | **PASS** |
| **Mass Assignment** | Supplying `organizationId` during registration or `role`/`passwordHash` in `PendingAction.proposedChanges`. | Registration creates isolated org; tampered `PendingAction` rejected `400 VALIDATION_ERROR` by allowlist. | **PASS** |
| **Spoofed / Malicious File Upload** | Uploading plain text or corrupted bytes renamed `.pdf`. | Rejected `400 INVALID_FILE_TYPE` via `%PDF-` magic-byte check. | **PASS** |
| **CSV Formula Injection** | Candidate name `=CMD("calc")` exported in CSV report. | Neutralized to `"'=CMD(""calc"")"`. | **PASS** |
| **HITL Non-Mutation** | AI tool `propose_stage_change` executes; candidate verified before approval. | Candidate stays in original stage until explicit `POST /approvals/:id/approve`. | **PASS** |
| **HITL Reject / Expiry / Duplicate / Conflict** | Reject, approve past `expiresAt`, double-approve same ID, approve after candidate `__v` changed. | Reject leaves DB untouched; expired -> `409 EXPIRED_ACTION`; duplicate & stale-state -> `409 CONFLICT_ERROR`. | **PASS** |
| **Audit Log Immutability** | Attempt `AuditLogModel.updateMany` in application layer. | Blocked by Mongoose pre-hook (`Audit logs are append-only`). | **PASS** |

---

## 3. Open Security Findings / Recommendations
- **0 Critical / High unresolved vulnerabilities** found in application code.
- **Production Deployment Note**: Ensure `JWT_SECRET` is a strong random secret (>= 32 chars) and `CORS_ORIGIN` is restricted to the deployed Vercel domain.

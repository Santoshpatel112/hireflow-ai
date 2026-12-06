# HireFlow AI — Master QA Test Case Registry

| Test ID | Area | Scenario | Execution Layer |
|---|---|---|---|
| **ENV-01..05** | Health & Build | Server/Client boot, MongoDB connect, `/health`, CORS, `tsc`, `eslint`, prod build | Integration + CLI |
| **AUTH-01..15** | Authentication | Register, login, invalid pwd/email, missing fields, duplicate email, logout, unauthenticated block, expired/invalid JWT, cookie `HttpOnly`, refresh `/me`, bcrypt hash check | API Integration + E2E |
| **JOB-01..14** | Job CRUD | Valid create, missing title, invalid salary/exp/status, list, details, search, filter, sort, pagination, update, archive, candidate association | API Integration + E2E |
| **CAND-01..18** | Candidate CRUD | Create, missing name, invalid email/phone, neg exp, invalid notice, duplicate email, unassigned job, search, all filters, pagination, update, archive, resume upload/download | API Integration + E2E |
| **PIPE-01..10** | Pipeline Kanban | All 9 stages, drag-drop & drawer move, persist across refresh, stageHistory + actor, invalid transition rejection, viewer block, concurrent/sequential moves, filters, counts | API Integration + E2E |
| **CSV-01..17** | CSV Cleaning | Valid, duplicate email, invalid email, missing name, invalid phone, neg exp, missing notice, whitespace, uppercase email, missing/extra cols, wrong delimiter, empty CSV, 300-row batch, malformed CSV, formula injection `=+-@\t\r`, inline fix, exclude, report download | Unit + API Integration + E2E |
| **DOC-01..11** | Documents & RAG | PDF, DOCX, TXT upload, unsupported, corrupted PDF, empty doc, >10MB, spoofed PDF, duplicate doc, delete cascade, re-index, org isolation, GridFS retrieval | API Integration + Unit |
| **AI-01..18** | Groq & RAG Eval | Live DB 10-question suite, empty result set, policy Q&A, page/chunk citations, multi-doc, conflicting docs, missing info `"I don't know"`, deleted doc exclusion, prompt injection isolation, fabricated/deleted citation rejection, `429`/`503`/timeout, 5-iter cap | AI Eval + Live API |
| **HITL-01..15** | Approvals & Audit | Propose stage/update, UI card, approve/reject, no direct DB mutation, unauth/viewer/cross-org/expired/duplicate/stale-state/protected-field/other-candidate/conversational-yes blocks, append-only audit logs | Security + API + E2E |
| **SEC-01..12** | RBAC & AppSec | 4-role matrix (`ADMIN`, `RECRUITER`, `HIRING_MANAGER`, `VIEWER`), CSRF, IDOR, NoSQL `$`-injection, XSS, mass assignment, rate limiting | Security Suite |
| **UI-01..10** | Responsiveness & UX | Desktop (`1440x900`), Laptop (`1280x800`), Tablet (`768x1024`), Mobile (`390x844`), zero horizontal overflow, dark mode, modals, global search, dashboard live counts, full 32-step journey | Playwright E2E |

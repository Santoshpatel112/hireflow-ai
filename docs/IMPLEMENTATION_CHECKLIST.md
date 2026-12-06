# HireFlow AI — Critical Design Review & Implementation Checklist

## 1. Principal Architect Critical Design Review

| Review Area | Identified Risk / Gap | Resolution Implemented |
|---|---|---|
| **Missing Functional Requirements** | Global search, breadcrumb navigation, notification read-state, and Admin user management were under-specified in raw API list. | Implemented `/api/v1/users`, `/api/v1/notifications`, `/api/v1/dashboard/search`, breadcrumb bar, and Admin RBAC settings UI. |
| **Inconsistent DB Relationships** | `Candidate.email` global uniqueness would break multi-tenancy and block archived re-application. | Implemented unique partial index `{ organizationId: 1, email: 1 }` conditioned on `{ isArchived: false }`. |
| **Missing API Contracts** | Missing endpoints for `GET /csv-imports/sample-messy`, `POST /documents/:id/reindex`, `GET /candidates/:id/resume`, and conversation management. | Implemented all contracts in `server/src/modules/` with RBAC and CSRF enforcement. |
| **Security Vulnerabilities** | Stateless JWT stale revocation, concurrent approval races, CSV formula injection, HM IDOR. | `authenticate` checks live DB `status`/`role`; `approvePendingAction` uses atomic `PENDING -> EXECUTING` lock + `__v` stale-state check + idempotency key; CSV export neutralizes `=+-@\t\r`; HM scoping enforced in services. |
| **AI Tool-Calling Risks** | Hallucinated IDs, infinite loops, prompt injection via uploaded documents. | Bounded 5-iteration loop, Zod tool validation, `<untrusted_document_chunk>` wrapping, and server-side citation verifier stripping unverified IDs. |
| **RAG Retrieval Limitations** | Local `mongod` lacks Atlas `$vectorSearch`; DOCX lacks pages. | Dual-mode retrieval (`$vectorSearch` + bounded `local_cosine_fallback`) with explicit `retrievalMode` metadata and nullable `pageNumber`. |
| **Scalability & Deployment** | Ephemeral PaaS disk loses local uploads. | Implemented `MongoGridFsStorageAdapter` so all binary resumes, documents, vectors, and logs persist inside MongoDB. |

---

## 2. Phased Implementation Checklist

- [x] **Phase 0 — Requirements & Planning**
- [x] **Phase 1 — Project Initialization**
- [x] **Phase 2 — Authentication & RBAC**
- [x] **Phase 3 — Job & Candidate CRUD**
- [x] **Phase 4 — Recruitment Pipeline Kanban**
- [x] **Phase 5 — CSV Import & Data Cleaning**
- [x] **Phase 6 — Document Management & RAG**
- [x] **Phase 7 — Groq AI Integration & Assistant**
- [x] **Phase 8 — Human-in-the-Loop Action Approvals**
- [x] **Phase 9 — Dashboard & Defitex UI Polish**
- [x] **Phase 10 — Testing & Security Verification**
- [x] **Phase 11 — Deployment & Documentation**

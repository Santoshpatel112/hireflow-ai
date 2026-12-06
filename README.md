<div align="center">

<p>
  <img src="docs/assets/hireflow-logo.svg" alt="HireFlow AI logo" width="92" height="92">
</p>

<h1>HireFlow AI</h1>

<p><strong>A role-aware applicant tracking system with grounded AI and human-controlled actions</strong></p>

<p>
  <strong>Powered by</strong><br>
  <a href="https://defitex.in/" rel="noopener noreferrer">
    <img src="docs/assets/defitex-logo.svg" alt="Defitex Innovative Solutions" width="154">
  </a>
</p>

[![CI](https://github.com/Santoshpatel112/hireflow-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/Santoshpatel112/hireflow-ai/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

**HireFlow AI** brings job postings, applicant submissions, candidate review, recruitment stages, document search, and audit history into one organization-scoped workspace. Its AI assistant retrieves permitted live data and document evidence; it can propose candidate changes, but only an authorized administrator can approve and apply them.

[Features](#product-overview) · [Screenshots](#screenshots) · [Architecture](#architecture-and-workflows) · [Setup](#getting-started) · [API](#api-reference) · [Security](#security-and-data-boundaries)

</div>

---

## Contents

- [Product overview](#product-overview)
- [Screenshots](#screenshots)
- [Architecture and workflows](#architecture-and-workflows)
- [Technology](#technology)
- [Features](#features)
- [Database model](#database-model)
- [API reference](#api-reference)
- [Security and data boundaries](#security-and-data-boundaries)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Testing and CI](#testing-and-ci)
- [Project structure](#project-structure)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Product overview

Recruiting work is often split between spreadsheets, email, applicant forms, and disconnected policy documents. HireFlow AI provides a shared workflow for:

- **Organization administrators** managing jobs, applications, candidate profiles, CSV imports, interview and recruitment stages, documents, approvals, and audit activity.
- **Applicants** exploring open roles, submitting a resume-backed application, maintaining a profile, saving jobs, and checking application progress.

The application has two server-enforced roles: `ADMIN` and `USER`. Public self-registration creates an applicant account. Administrator access is provisioned separately or through the local demo seed.

### End-to-end hiring workflow

```mermaid
flowchart LR
  subgraph Recruiter["Administrator workspace"]
    A["Create or update job"] --> B["Publish open job"]
    B --> C["Review applications"]
    C --> D["Review candidate profile and resume"]
    D --> E["Move candidate through validated stages"]
    E --> F["Record interview, decision, and notes"]
    F --> G["Dashboard, notifications, and audit history"]
  end

  subgraph Applicant["Applicant workspace"]
    H["Register or sign in"] --> I["Browse public open jobs"]
    I --> J["Complete application and attach resume"]
    J --> K["Track status and interview details"]
    I --> L["Save jobs and update profile"]
  end

  B --> I
  J --> M["API validates identity, job, and file"]
  M --> N["Candidate profile linked to signed-in user"]
  M --> O["Application linked to user, candidate, and job"]
  N --> C
  O --> C
  G --> K

  classDef action fill:#fff0f2,stroke:#d32a43,color:#280b27
  classDef system fill:#f8f2f9,stroke:#6f4a70,color:#280b27
  class A,B,C,D,E,F,H,I,J,K,L action
  class G,M,N,O system
```

An application submission is associated with the authenticated applicant, organization, job, and candidate record. The API validates that the job is open, the submitted email matches the signed-in identity, a supported resume is present, and the applicant has not already applied to that job.

## Screenshots

These screenshots show the product’s administrator and applicant experiences. The five featured screens are the images supplied for this README; additional local captures are available below. Profile and CSV screenshots in the expanded gallery mask contact fields.

### Product preview

<table>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/26-admin-dashboard.png" alt="HireFlow administrator dashboard with recruitment metrics and pipeline charts" width="100%">
      <br><strong>Recruitment dashboard</strong>
      <br><sub>Live hiring metrics, pipeline distribution, and assistant entry point.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/27-admin-ai-assistant.png" alt="HireFlow administrator AI assistant" width="100%">
      <br><strong>Administrator AI assistant</strong>
      <br><sub>Recruitment conversations grounded in records and document evidence.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/29-applicant-dashboard.png" alt="HireFlow applicant dashboard" width="100%">
      <br><strong>Applicant portal</strong>
      <br><sub>Application status, upcoming interviews, and job discovery.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/30-career-assistant.png" alt="HireFlow AI career assistant for applicants" width="100%">
      <br><strong>AI Career Assistant</strong>
      <br><sub>Career guidance within the applicant workspace.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/28-login.png" alt="HireFlow sign-in screen" width="100%">
      <br><strong>Sign in</strong>
      <br><sub>Branded entry to the recruitment workspace.</sub>
    </td>
  </tr>
</table>

<details>
  <summary><strong>Browse additional product screenshots</strong></summary>
  <br>
  <table>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/02-jobs-page.png" alt="Job listings and filters" width="100%"><br><strong>Job listings</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/11-job-create.png" alt="Create a job form" width="100%"><br><strong>Create a job</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/08-applications.png" alt="Administrator application list" width="100%"><br><strong>Applications</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/09-candidates.png" alt="Candidate directory" width="100%"><br><strong>Candidate directory</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/10-candidate-detail.png" alt="Candidate profile and stage history" width="100%"><br><strong>Candidate details</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/04-pipeline-kanban.png" alt="Recruitment pipeline board" width="100%"><br><strong>Recruitment pipeline</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/03-csv-import-complete.png" alt="CSV import completion summary" width="100%"><br><strong>CSV import report</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/25-csv-clean-preview.png" alt="CSV cleaning preview with identity fields masked" width="100%"><br><strong>CSV cleaning preview</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/12-documents.png" alt="Organization document library" width="100%"><br><strong>Document library</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/14-floating-assistant.png" alt="Floating AI assistant widget" width="100%"><br><strong>Floating assistant</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/15-approvals.png" alt="AI action approval center" width="100%"><br><strong>Action approvals</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/16-audit-logs.png" alt="Audit log history" width="100%"><br><strong>Audit logs</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/17-admin-settings.png" alt="Administrator settings" width="100%"><br><strong>Administrator settings</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/19-explore-jobs.png" alt="Applicant open job listings" width="100%"><br><strong>Explore jobs</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/20-explore-job-detail.png" alt="Applicant job details" width="100%"><br><strong>Job details</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/21-my-applications.png" alt="Applicant application history" width="100%"><br><strong>My applications</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/23-applicant-profile.png" alt="Applicant profile with phone field masked" width="100%"><br><strong>Applicant profile</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/24-applicant-settings.png" alt="Applicant settings" width="100%"><br><strong>Applicant settings</strong></td>
    </tr>
    <tr>
      <td align="center" width="50%"><img src="docs/screenshots/00-register-desktop.png" alt="Applicant registration" width="100%"><br><strong>Applicant registration</strong></td>
      <td align="center" width="50%"><img src="docs/screenshots/05-dashboard-mobile.png" alt="HireFlow dashboard on a mobile viewport" width="100%"><br><strong>Mobile dashboard</strong></td>
    </tr>
  </table>
</details>

## Architecture and workflows

HireFlow is a **modular monolith**: a React single-page application calls a versioned Express API, which owns authentication, authorization, validation, business rules, AI orchestration, and MongoDB access.

### System architecture

```mermaid
flowchart LR
  subgraph Client["Browser · React 18 / TypeScript"]
    Pages["Role-gated pages and layouts"]
    Query["TanStack Query"]
    ApiClient["apiRequest · cookies + CSRF header"]
    Pages --> Query --> ApiClient
  end

  ApiClient -->|"HTTPS /api/v1"| Express["Express API"]
  subgraph Server["Node.js / TypeScript server"]
    Middleware["Helmet · CORS · rate limits · sanitization"]
    Auth["JWT session · organization · role checks"]
    Validate["Zod request validation"]
    Modules["Domain services and controllers"]
    Agent["AI agent · bounded tool loop"]
    Registry["Role-filtered tool registry"]
    Verify["Evidence and citation verifier"]
    Middleware --> Auth --> Validate --> Modules
    Modules --> Agent --> Registry
    Registry --> Verify
  end

  Express --> Middleware
  Modules --> Mongo[("MongoDB · Mongoose collections")]
  Modules --> GridFS[("MongoDB GridFS · private uploaded files")]
  Modules --> Audit["Audit logs and notifications"]
  Agent <-->|"tool calls / structured answer"| Groq["Groq API"]
  Registry --> Mongo

  subgraph RAG["Document retrieval"]
    Ingest["PDF / DOCX / TXT validation and extraction"]
    Chunks["Page-aware chunks"]
    Embedding["Transformers.js embedding model"]
    Vector["Atlas vector search or bounded local cosine fallback"]
    Ingest --> Chunks --> Embedding --> Vector
  end
  Modules --> Ingest
  Vector --> Mongo
  Vector --> Registry

  Registry -->|"proposal only"| Pending["PendingAction"]
  Pending --> Review["Administrator approval route"]
  Review --> Mongo
  Review --> Audit

  classDef client fill:#f5eef7,stroke:#654468,color:#280b27
  classDef service fill:#fff0f2,stroke:#d32a43,color:#280b27
  classDef data fill:#eef8f3,stroke:#36805d,color:#152b20
  class Pages,Query,ApiClient client
  class Middleware,Auth,Validate,Modules,Agent,Registry,Verify,Groq,Ingest,Chunks,Embedding,Vector,Review service
  class Mongo,GridFS,Audit,Pending data
```

### AI request and evidence workflow

The model does not receive database access. It can only request tools exposed to the current role; the server validates tool arguments, applies organization/user filters, records retrieved evidence, verifies citations, and then persists the conversation.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI as React assistant
  participant API as Express API
  participant Auth as Authentication and RBAC
  participant Agent as AI agent
  participant LLM as Groq
  participant Tools as Zod-validated tool registry
  participant DB as MongoDB / GridFS
  participant RAG as Embedding and vector retrieval

  User->>UI: Ask question with conversationId and clientRequestId
  UI->>API: POST /api/v1/ai/chat + session cookie + CSRF
  API->>Auth: Authenticate user and resolve organization/role
  Auth-->>API: Authorized identity
  API->>Agent: Message + bounded conversation history
  Agent->>LLM: Prompt + tools permitted for role
  loop Until synthesis or bounded tool-call limit
    LLM-->>Agent: Tool request or structured answer
    opt Tool request
      Agent->>Tools: Validate name, role, and arguments
      alt Live record lookup
        Tools->>DB: Organization-scoped job/candidate/application query
        DB-->>Tools: Allowlisted records
      else Document question
        Tools->>RAG: Search organization-scoped document chunks
        RAG->>DB: Vector or bounded local retrieval
        DB-->>RAG: Matching indexed chunks
        RAG-->>Tools: Chunks, document labels, and page metadata
      end
      Tools-->>Agent: Structured tool result and current-turn evidence
      Agent->>LLM: Tool result
    end
  end
  Agent->>Agent: Validate JSON, evidence IDs, labels, fields, and excerpts
  Agent->>DB: Persist user and assistant messages with verified sources
  Agent-->>API: Structured answer, sources, and proposal metadata
  API-->>UI: Standard success response
  UI-->>User: Render answer, evidence cards, and approval links
```

### AI proposal and approval workflow

```mermaid
flowchart LR
  Ask["Administrator asks for a candidate change"] --> Propose["AI proposal tool"]
  Propose --> Check["Validate role, organization, target, fields, and current version"]
  Check --> Pending["Create expiring PendingAction"]
  Pending --> AuditProposed["Record proposal in audit log"]
  Pending --> UI["Show proposal for human review"]
  UI --> Decision{"Administrator decision"}
  Decision -->|"Reject"| Reject["Mark rejected · no candidate mutation"]
  Reject --> AuditReject["Audit rejection"]
  Decision -->|"Approve"| Recheck["Re-check role, tenant, expiry, version, and allowed fields"]
  Recheck -->|"Stale / invalid"| Conflict["Mark conflict or return controlled error"]
  Recheck -->|"Valid"| Apply["Apply approved candidate update"]
  Apply --> AuditApprove["Audit approval and mutation"]
  Apply --> Notify["Notify relevant user"]

  classDef proposal fill:#fff0f2,stroke:#d32a43,color:#280b27
  classDef safe fill:#eef8f3,stroke:#36805d,color:#152b20
  class Ask,Propose,Pending,UI,Decision proposal
  class Check,AuditProposed,Reject,AuditReject,Recheck,Conflict,Apply,AuditApprove,Notify safe
```

## Technology

| Area | Technology | Actual use |
|---|---|---|
| Web client | React 18, TypeScript, Vite | Role-specific SPA, forms, layouts, and assistant views. |
| Styling and UI | Tailwind CSS, Lucide React | Design tokens, responsive screens, icons, and dashboard styling. |
| Client routing/state | React Router, TanStack Query | Protected routes and server-state loading/invalidation. |
| API | Node.js, Express, TypeScript | Versioned REST API under `/api/v1`. |
| Data | MongoDB, Mongoose | Tenant-scoped records, indexes, and model validation. |
| File storage | MongoDB GridFS | Private resume and document file contents. |
| Input validation | Zod | Request validation and strict AI tool argument validation. |
| AI | Groq SDK | Server-side tool-calling and structured answer generation. |
| Embeddings | `@huggingface/transformers` | Local `Xenova/all-MiniLM-L6-v2` embeddings for document chunks and queries. |
| Document parsing | `pdf-parse`, `mammoth` | PDF and DOCX text extraction; TXT is decoded as UTF-8. |
| CSV | `csv-parse` | Candidate import parsing, normalization, validation, and reports. |
| Security and logs | Helmet, CORS, express-rate-limit, Pino | HTTP middleware, rate limiting, and structured server logging. |
| Tests | Jest, Supertest, mongodb-memory-server, Vitest, React Testing Library, Playwright | Backend tests, frontend component tests, and an available end-to-end runner. |
| Delivery | Docker, Docker Compose, GitHub Actions | Container setup and CI checks/builds. |

## Features

### Administrator workspace

- **Dashboard:** API-backed hiring metrics, application activity, stage distribution, hiring funnel, recent candidates/activity/imports, and pending approvals.
- **Jobs:** Create, edit, search, filter, inspect, and archive organization job postings. Job statuses include `DRAFT`, `OPEN`, `ON_HOLD`, `CLOSED`, and `ARCHIVED`.
- **Applications:** Review submitted applications, associated applicant/candidate/job records, resumes, status history, review notes, and interview schedules.
- **Candidates:** Search and filter candidate profiles by stage, job, experience, notice period, and skills; inspect resumes and stage history; add recruiter notes.
- **Recruitment pipeline:** Manage candidate progression across `APPLIED`, `SCREENING`, `SHORTLISTED`, `INTERVIEW`, `TECHNICAL_ROUND`, `HR_ROUND`, `OFFERED`, `HIRED`, and `REJECTED`. Server-side transition rules reject invalid moves.
- **CSV import:** Upload a CSV of up to 2,000 rows, map source columns, normalize values, preview validation and duplicates, edit or exclude rows, then import valid rows in batches. The report can be downloaded as a formula-injection-safe CSV.
- **Documents:** Upload and index PDF, DOCX, and TXT policy, job-specification, and interview-guide documents; inspect chunk metadata; search indexed content; reindex or delete documents.
- **Action approvals:** Review, approve, or reject AI-created candidate change proposals. Approval rechecks tenant, permission, expiry, expected candidate version/state, and allowed fields.
- **Audit logs and notifications:** Review organization-scoped changes and user notifications.
- **Settings:** View account and organization details, manage organization users/roles/status, and set the interface theme.

### Applicant portal

- Register as an applicant and browse only open, non-expired jobs in the applicant’s organization.
- View job requirements, save/unsave jobs, and submit one application per job.
- Submit an application with a required PDF, DOC, or DOCX resume and validated profile/job fields.
- Track application status and status history, scheduled interview details, saved jobs, and profile/resume information.
- Use the applicant Career Assistant and the floating assistant; applicant AI tools are limited to public jobs and the signed-in applicant’s own applications.

### AI assistant and floating widget

- Uses the same server-side Groq agent and API for both the standalone assistant pages and the bottom-right authenticated-page widget.
- Supports persisted conversations and previous-turn context. Older conversation context is bounded with an extractive recap rather than sent without limit.
- Uses the caller’s role to select tools. It never gives applicants access to candidate search, organization pipeline, private documents, or proposal tools.
- Verifies cited record IDs and returned facts/document chunks against evidence retrieved in the current request. Invalid or missing evidence produces an explicit fallback instead of a fabricated citation.
- Renders a safe Markdown subset (headings, paragraphs, lists, tables, bold, and inline code), source cards/links, loading/error states, and human-approval notices.
- The launcher is fixed at the lower-right, supports Escape to close and Enter/Shift+Enter input, has a reduced-motion-aware float animation, and shows unread state only for a newly completed assistant response while closed.

#### Available AI tools

| Tool | Role | Purpose |
|---|---|---|
| `search_public_jobs` | `USER` | Search public open, non-expired roles. |
| `get_job_details` | `ADMIN`, `USER` | Retrieve a specific job; applicant results are limited to public jobs. |
| `get_my_applications` | `USER` | Retrieve the signed-in applicant’s own safe application summary. |
| `get_application_status` | `USER` | Retrieve an owned application’s status and interview details. |
| `search_candidates` | `ADMIN` | Search organization-scoped candidate profiles. |
| `get_candidate_details` | `ADMIN` | Retrieve candidate details and stage history. |
| `search_jobs` | `ADMIN` | Search organization job records. |
| `get_pipeline_summary` | `ADMIN` | Summarize live recruitment stage counts. |
| `search_documents` | `ADMIN` | Retrieve organization-scoped document chunks for RAG. |
| `propose_stage_change` | `ADMIN` | Create a pending stage-change proposal. |
| `propose_candidate_update` | `ADMIN` | Create a pending candidate-field update proposal. |

Every tool has a strict Zod argument schema and applies role and tenant checks on the server. Proposals are not direct database writes.

### Document RAG lifecycle

1. Validate file extension, MIME type, size, and file signature; accept PDF, DOCX, or TXT.
2. Store the private source file in MongoDB GridFS and extract text (PDF extraction retains page numbers; DOCX/TXT may not have page numbers).
3. Normalize and split content into overlapping chunks; generate local 384-dimensional embeddings with `Xenova/all-MiniLM-L6-v2`.
4. Persist `Document` metadata and organization-scoped `DocumentChunk` records.
5. Search with MongoDB Atlas Vector Search when configured, otherwise use the bounded local cosine-similarity fallback.
6. Pass retrieved chunks to the AI as untrusted reference text, then verify citations against the retrieval result before returning them.

## Database model

All business records are associated with an organization. User-owned records such as conversations, saved jobs, and applications also carry user references where appropriate.

```mermaid
erDiagram
  ORGANIZATION ||--o{ USER : contains
  ORGANIZATION ||--o{ JOB : owns
  ORGANIZATION ||--o{ CANDIDATE : owns
  ORGANIZATION ||--o{ APPLICATION : owns
  ORGANIZATION ||--o{ DOCUMENT : owns
  ORGANIZATION ||--o{ CSV_IMPORT_JOB : owns
  ORGANIZATION ||--o{ CHAT_CONVERSATION : owns
  ORGANIZATION ||--o{ PENDING_ACTION : owns
  ORGANIZATION ||--o{ AUDIT_LOG : records
  ORGANIZATION ||--o{ NOTIFICATION : sends

  USER ||--o{ APPLICATION : submits
  USER ||--o{ CHAT_CONVERSATION : owns
  USER ||--o{ SAVED_JOB : saves
  USER ||--o{ CSV_IMPORT_JOB : uploads
  USER ||--o{ DOCUMENT : uploads
  USER ||--o{ PENDING_ACTION : requests
  USER ||--o{ AUDIT_LOG : performs
  USER ||--o{ NOTIFICATION : receives
  USER o|--o{ JOB : manages

  JOB ||--o{ APPLICATION : receives
  JOB o|--o{ CANDIDATE : assigned_to
  JOB ||--o{ SAVED_JOB : bookmarked_as
  CANDIDATE ||--o{ APPLICATION : represents
  CANDIDATE ||--o{ PENDING_ACTION : target
  DOCUMENT ||--o{ DOCUMENT_CHUNK : indexed_as
  CHAT_CONVERSATION ||--o{ PENDING_ACTION : proposes
```

Key collections include `Organization`, `User`, `Job`, `Candidate`, `Application`, `SavedJob`, `CsvImportJob`, `Document`, `DocumentChunk`, `ChatConversation`, `PendingAction`, `AuditLog`, and `Notification`. Application records link the signed-in user, job, and candidate profile; document chunks carry both `documentId` and `organizationId` for tenant-safe retrieval. See the [database schema reference](docs/DATABASE_SCHEMA.md) for field and index details.

## API reference

The API base path is `/api/v1`. Successful responses use `{ "success": true, "data": ..., "meta"?: ... }`; errors use `{ "success": false, "message": "...", "code": "...", "details"?: ... }`.

| Module | Main routes | Access |
|---|---|---|
| Health | `GET /health` | Public |
| Authentication | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Public registration/login; authenticated session for logout/me |
| Users | `GET /users`, `POST /users`, `PATCH /users/:id`, `GET /users/hiring-managers` | `ADMIN` |
| Jobs | `GET /jobs`, `GET /jobs/:id`, `POST /jobs`, `PATCH /jobs/:id`, `POST /jobs/:id/archive` | Authenticated; writes are `ADMIN`; applicants see public listings |
| Candidates | `GET /candidates`, `POST /candidates`, `GET /candidates/:id`, `PATCH /candidates/:id`, archive/notes/resume routes | `ADMIN` |
| Applicant profile | `/applicant/profile`, `/applicant/resume`, `/applicant/saved-jobs` | `USER`, own account |
| Applications | `POST /applications`, `GET /applications/mine`, `GET /applications/summary`, `GET /applications`, `GET /applications/:id`, status/review/resume routes | Applicant-owned routes for `USER`; organization review routes for `ADMIN` |
| Pipeline | `GET /pipeline`, `PATCH /pipeline/candidates/:id/stage` | `ADMIN` |
| CSV imports | `/csv-imports`, `/csv-imports/sample`, `/csv-imports/sample-messy`, upload/preview/confirm/report routes | `ADMIN` |
| Documents | `/documents`, upload/detail/download/reindex/search/delete routes | `ADMIN` |
| AI conversations | `/ai/conversations`, `/ai/conversations/:id`, `DELETE /ai/conversations/:id` | Authenticated; caller-owned |
| AI chat | `POST /ai/chat` | Authenticated; role-filtered tools; requires `message` and UUID `clientRequestId` |
| Approvals | `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/reject` | `ADMIN` |
| Audit | `GET /audit-logs` | `ADMIN` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` | Authenticated; caller-owned |
| Dashboard | `GET /dashboard/overview`, `GET /dashboard/search` | Authenticated; organization-scoped |

Mutating routes require the session cookie and a matching CSRF cookie/header, except public login and registration. The application submission endpoint uses multipart form data and requires a `resume` upload. The complete route contract is maintained in [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

## Security and data boundaries

- **Authentication:** JWT is stored in an HTTP-only cookie; passwords are hashed with bcrypt. Account status and role are checked by server middleware.
- **CSRF:** State-changing requests use a double-submit token sent as `X-CSRF-Token`.
- **RBAC and tenant isolation:** Routes and AI tools authorize server-side; database filters include organization and, for applicant records, the authenticated user.
- **Validation:** Zod schemas validate API inputs and AI tool arguments. Request sanitization and strict tool schemas reduce unsafe query input.
- **Rate limiting:** Global API limits are combined with tighter authentication and AI chat limits.
- **File safety:** Resume/document content is not served from a public directory; upload endpoints validate type and signatures, and downloads are authenticated/authorized.
- **RAG injection handling:** Document text is treated as untrusted reference data, not system instructions.
- **AI write safety:** AI proposal tools create pending actions. Approval checks role, organization, expiry, target state/version, and allowed fields before applying a change; approvals are auditable and idempotency is enforced.
- **Audit data:** Audit records are append-only through the application model hooks and include actor, entity, action, and request correlation details.

`Helmet` is configured, but the Express app explicitly disables its Content Security Policy. Review CSP and deployment headers before exposing a production deployment. Use a unique production `JWT_SECRET`, HTTPS, a restricted `CORS_ORIGIN`, and an appropriately secured MongoDB deployment.

## Getting started

### Prerequisites

- Node.js 22 or newer (the GitHub Actions workflow uses Node 22).
- npm.
- MongoDB locally or a MongoDB Atlas connection string.
- Optional Groq API key for live AI generation.

### Local development

```bash
git clone https://github.com/Santoshpatel112/hireflow-ai.git
cd hireflow-ai

# Configure the server
cp server/.env.example server/.env
# Edit server/.env: set MONGODB_URI and a unique JWT_SECRET.

# Install dependencies
ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm --prefix server ci
npm --prefix client ci

# Optional: create local demo data
npm run seed

# Terminal 1
npm run dev:server

# Terminal 2
npm run dev:client
```

Open [http://localhost:5173](http://localhost:5173). The Vite development server proxies `/api` requests to `http://localhost:5001` by default. Local development demo accounts are shown on the login screen; the seed script documents the local demo credentials in its output/documentation. Do not reuse demo credentials in a deployed environment.

The embedding model is loaded locally when needed and may require a first-run model download. Set `GROQ_API_KEY` to enable live AI responses. For MongoDB Atlas vector search, configure the vector index and set `VECTOR_SEARCH_ENABLED=true`; otherwise the server uses its bounded local cosine fallback.

### Docker Compose

```bash
docker compose up --build -d
```

The compose file starts MongoDB, the API, and the static client:

- Client: `http://localhost:8080`
- API health: `http://localhost:5001/api/v1/health`
- MongoDB: `mongodb://localhost:27017`

Set a strong `JWT_SECRET` and any required AI configuration in the shell/environment before starting containers. The compose default JWT secret is for local convenience only.

## Environment variables

Server variables are parsed in `server/src/config/env.ts`; the checked-in [`server/.env.example`](server/.env.example) contains example values. Never commit real secrets.

| Variable | Purpose | Default / required |
|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | `development` |
| `PORT` | Express listening port | `5001` |
| `MONGODB_URI` | MongoDB connection string | Local MongoDB URI; set for your environment |
| `JWT_SECRET` | Session signing secret; minimum 16 characters | Development-only default; replace for every deployment |
| `JWT_EXPIRES_IN` | Session lifetime | `8h` |
| `CORS_ORIGIN` | Comma-separated allowed browser origins | `http://localhost:5173` |
| `GROQ_API_KEY` | Server-side Groq API credential | Optional; required for live AI completions |
| `GROQ_MODEL` | Groq model identifier | `llama-3.3-70b-versatile` |
| `GROQ_TIMEOUT_MS` | Groq request timeout (1,000–120,000 ms) | `25000` |
| `GROQ_MAX_TOKENS` | Completion token ceiling (100–8,192) | `1500` |
| `VECTOR_SEARCH_ENABLED` | Select Atlas vector search when `true` | `false` |
| `EMBEDDING_MODEL` | Transformers.js embedding model | `Xenova/all-MiniLM-L6-v2` |
| `VITE_API_URL` | Optional client API origin; `/api/v1` is appended | Same-origin `/api/v1` |
| `VITE_PORT` | Vite development server port | `5173` |
| `VITE_PROXY_TARGET` | Vite `/api` proxy destination | `http://localhost:5001` |

`VITE_*` values are client-side build configuration and must not contain credentials. Production startup rejects a `JWT_SECRET` beginning with the development default prefix.

## Testing and CI

Run the repository scripts from the root:

```bash
npm run typecheck       # server and client TypeScript checks
npm run lint            # server and client ESLint
npm run test:unit       # server unit tests and client component tests
npm run test:integration
npm run test:security
npm run test:ai
npm run test:server     # complete Jest suite
npm run test:client     # complete Vitest suite
npm run build           # production server and client builds
npm run test:e2e        # Playwright end-to-end runner
npm run test:all        # typecheck, lint, build, tests, and E2E
```

Backend tests use Jest/Supertest and may use `mongodb-memory-server`; Groq calls are mocked in tests. Frontend component tests use Vitest and React Testing Library. The E2E runner is available through `npm run test:e2e`; it is not part of the checked-in GitHub Actions workflow.

The GitHub Actions CI workflow runs on pushes and pull requests to `main` and `master`. It installs server/client dependencies, runs TypeScript checks and ESLint, executes backend and frontend tests, and builds both applications with Node 22.

## Project structure

```text
hireflow-ai/
├── client/
│   ├── src/
│   │   ├── components/       # shared layouts, dashboard, pipeline, approvals, UI
│   │   ├── features/         # jobs, applications, candidates, CSV, documents, AI
│   │   ├── hooks/            # authentication, theme, and shared hooks
│   │   ├── lib/              # API client and utilities
│   │   ├── styles/           # global styles and design tokens
│   │   └── types/            # shared client domain types
│   └── tests/                # frontend unit/component and E2E tests
├── server/
│   ├── src/
│   │   ├── config/           # env, MongoDB, Groq, and logging configuration
│   │   ├── middleware/       # auth, CSRF, validation, rate limit, sanitization
│   │   ├── modules/          # API routes, controllers, services, Mongoose models
│   │   ├── services/         # embedding and file storage adapters
│   │   └── utils/            # API responses, errors, file validation
│   └── tests/                # Jest unit, API, integration, AI, and security suites
├── docs/                     # architecture, API, database, AI, RAG, security, QA
│   └── screenshots/          # genuine local application captures
├── scripts/                  # seed/E2E helpers and clean/messy CSV samples
├── .github/workflows/        # CI
├── docker-compose.yml
└── README.md
```

## Roadmap

The following are potential follow-ups, **not claims of implemented functionality**:

- Expand automated browser coverage for the full applicant-to-admin workflow and responsive widget states.
- Add an OpenAPI specification generated from the existing route schemas.
- Add operational dashboards for AI retrieval quality and model/tool failure rates.
- Evaluate a managed object-storage adapter for deployments that outgrow MongoDB GridFS.

## Contributing

1. Open an issue describing the behavior or change.
2. Keep changes scoped to the relevant client feature or server module.
3. Add focused tests for new behavior and tenant/role boundaries.
4. Run `npm run typecheck`, `npm run lint`, and relevant test commands before opening a pull request.
5. Document API, environment, and security changes in the corresponding `docs/` pages.

## License

No `LICENSE` file is present in this repository snapshot. The project’s license and reuse terms are therefore not specified here.

---

**Related documentation:** [Architecture](docs/ARCHITECTURE.md) · [API contracts](docs/API_DOCUMENTATION.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [AI tools](docs/AI_AGENT.md) · [RAG pipeline](docs/RAG_PIPELINE.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md)

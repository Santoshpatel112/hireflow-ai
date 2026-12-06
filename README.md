# hireflow-ai
hireflow-ai, defitex, mern-stack, agentic-ai, groq, recruitment, applicant-tracking-system, rag, llm, mongodb, express, react, nodejs

# HireFlow AI — Agentic AI Recruitment Management System

**HireFlow AI** is a full-stack, multi-tenant Agentic AI Applicant Tracking System (ATS) built with the MERN + TypeScript stack, Groq tool-calling LLM orchestration, local Transformers.js RAG embeddings, and strict Human-in-the-Loop (HITL) governance. Its enterprise SaaS interface translates the corporate visual identity of [defitex.in](https://defitex.in/) (deep plum, crimson pill CTAs, crisp white cards on soft lavender surfaces, numbered horizontal steppers, and full dark mode support).

---

## Features

- **Authentication & RBAC**: JWT `HttpOnly` cookie sessions, double-submit CSRF protection (`X-CSRF-Token`), bcrypt password hashing, organization multi-tenancy, and 2 server-enforced roles (`ADMIN` recruitment administrator, `USER` job applicant).
- **Applicant Portal**: Public applicant self-registration (always creates `USER`), explore open jobs, one-click apply (duplicate-safe per user + job), My Applications with live status, saved jobs, editable profile, resume upload/download, and an AI Career Assistant.
- **Job Management**: Full CRUD, soft-archival, search/filter/sort/pagination, hiring manager assignment, and per-job stage analytics.
- **Candidate Management**: Full CRUD, email normalization, deliberate duplicate detection (`409 Conflict`), private PDF/DOCX resume upload & authorized download, recruiter notes, and stage history.
- **Recruitment Pipeline**: 9-stage drag-and-drop Kanban board (`dnd-kit`), server-validated transition matrix, optimistic UI with rollback on error, and slide-over candidate drawer.
- **CSV Import & Data Cleaning**: 4-step guided wizard (`Upload` → `Map` → `Clean & Preview` → `Import Report`), whitespace/email/phone/skills/experience/notice normalization, duplicate detection, inline row editing, batched inserts, and formula-injection-safe CSV reports (plus clean & messy demo CSVs).
- **Document Management & RAG**: Private upload (`.pdf`, `.docx`, `.txt`) with magic-byte validation, page-aware text extraction (`pdf-parse`, `mammoth`), overlapping chunking, local `Xenova/all-MiniLM-L6-v2` embeddings via `@huggingface/transformers`, MongoDB Atlas `$vectorSearch` + bounded local cosine fallback, and `<untrusted_document_chunk>` prompt-injection isolation.
- **Agentic AI Assistant (Groq)**: Controlled 5-iteration tool-calling loop with 5 read-only tools and 2 proposal-only tools, Zod tool validation, server-side citation verification, and explicit insufficient-evidence handling.
- **Human-in-the-Loop Approvals**: AI never mutates records directly. Proposals create expiring `PendingAction` cards verified at approval time for RBAC, organization ownership, expiry, `__v` stale-state conflicts, and single-execution idempotency.
- **Audit Logs & Live Dashboard**: Append-only `AuditLog`, real-time-ready notifications, global search, and live MongoDB-aggregated Recharts visualizations.

---

## Tech Stack

- **Frontend**: React 18, TypeScript (strict), Vite, Tailwind CSS, Lucide React, React Router, TanStack Query, React Hook Form, Zod, dnd-kit, Recharts, Sonner.
- **Backend**: Node.js, Express.js, TypeScript (strict), Mongoose, Zod, JWT + HTTP-only cookies, bcryptjs, Multer, Pino, Groq SDK, `@huggingface/transformers`, `pdf-parse`, `mammoth`, `csv-parse`.
- **Testing & DevOps**: Jest, Supertest, `mongodb-memory-server`, Vitest, React Testing Library, Playwright, Docker, Docker Compose, GitHub Actions.

---

## Architecture & Documentation

- [SRS](docs/SRS.md)
- [Technical Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [REST API Documentation](docs/API_DOCUMENTATION.md)
- [AI Agent & Tool Registry](docs/AI_AGENT.md)
- [RAG Pipeline](docs/RAG_PIPELINE.md)
- [Security & Approval Model](docs/SECURITY.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Testing Guide](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Architectural Tradeoffs](docs/TRADEOFFS.md)

---

## Local Development Setup

### 1. Prerequisites
- Node.js `v20+` (verified on `v26.7.0`)
- MongoDB (`mongod` local instance or MongoDB Atlas URI)
- Optional: Groq API Key (`GROQ_API_KEY`) for live AI Assistant queries

### 2. Configure Environment
```bash
cp server/.env.example server/.env
# Edit server/.env to set MONGODB_URI, JWT_SECRET, and optionally GROQ_API_KEY
```

### 3. Install Dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### 4. Seed Demo Data (Optional)
```bash
npm run seed
```
Demo accounts created by `npm run seed` (password: `DemoPass123!`):
- **Admin**: `admin@hireflow.demo`
- **Recruiter**: `recruiter@hireflow.demo`
- **Hiring Manager**: `hm@hireflow.demo`
- **Viewer**: `viewer@hireflow.demo`

### 5. Run Development Servers
```bash
# Terminal 1 — Backend API (http://localhost:5001)
npm run dev:server

# Terminal 2 — Frontend Vite App (http://localhost:5173)
npm run dev:client
```

---

## Testing & Verification Commands

```bash
npm run typecheck      # Strict TypeScript checks (server + client)
npm run lint           # ESLint checks (server + client)
npm run test:server    # Jest + Supertest integration & unit suites (Groq mocked)
npm run test:client    # Vitest + React Testing Library component tests
npm run build          # Production builds for server & client
```

---

## Docker Setup

```bash
docker compose up --build -d
```
- Client UI: `http://localhost:8080`
- Backend Health: `http://localhost:5001/api/v1/health`

---

## Known Limitations
- Groq free-tier API calls are subject to provider rate limits (`429 AI_RATE_LIMITED` handled gracefully in UI).
- When `VECTOR_SEARCH_ENABLED=false` (local development without MongoDB Atlas M10+), semantic search runs over a bounded local cosine similarity fallback (`MAX_LOCAL_VECTOR_CHUNKS=2000`).
- All uploaded resumes and recruitment documents are stored directly inside MongoDB GridFS (`hireflow_files`).

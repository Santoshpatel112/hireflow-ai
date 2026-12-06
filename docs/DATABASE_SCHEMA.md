# HireFlow AI — MongoDB Schemas & Relationships

All collections (except `Organization`) include `organizationId: ObjectId` (indexed) as the mandatory tenant isolation boundary. Timestamps (`createdAt`, `updatedAt`) are enabled on all mutable schemas.

---

## 1. Entity Relationship Overview

```
Organization (1) ──< (N) User
Organization (1) ──< (N) Job
Organization (1) ──< (N) Candidate
Organization (1) ──< (N) Document ──< (N) DocumentChunk
Organization (1) ──< (N) CsvImportJob
Organization (1) ──< (N) ChatConversation ──< (N) PendingAction
Organization (1) ──< (N) AuditLog (append-only)
Organization (1) ──< (N) Notification

User (Hiring Manager) (1) ──< (N) Job (hiringManagerId)
Job (1) ──< (N) Candidate (assignedJobId)
Candidate (1) ──< (N) PendingAction (targetEntityId)
```

---

## 2. Collection Definitions

### 2.1 `organizations`
- `_id`: ObjectId
- `name`: String (required, trimmed)
- `slug`: String (unique, lowercase)
- `settings`: `{ defaultCurrency: String, allowViewerAiRead: Boolean }`
- `createdAt`, `updatedAt`

### 2.2 `users`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `fullName`: String (required)
- `email`: String (required, lowercase, trimmed, unique compound `{ organizationId: 1, email: 1 }` and global login uniqueness `{ email: 1 }` for unambiguous email login)
- `passwordHash`: String (required, `select: false`)
- `role`: Enum `['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER']` (required)
- `status`: Enum `['ACTIVE', 'DISABLED']` (default `'ACTIVE'`)
- `lastLoginAt`: Date
- `createdAt`, `updatedAt`

### 2.3 `jobs`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `title`: String (required, trimmed)
- `department`: String (required, index)
- `description`: String (required)
- `requiredSkills`: `[String]` (normalized lowercase/trimmed tokens, index)
- `experienceMin`: Number (min 0, required)
- `experienceMax`: Number (min `experienceMin`, required)
- `employmentType`: Enum `['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP']`
- `location`: String (required)
- `salaryRange`: `{ min: Number, max: Number, currency: String }`
- `hiringManagerId`: ObjectId (ref `User`, optional/required for HM scoping, index)
- `status`: Enum `['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED', 'ARCHIVED']` (default `'OPEN'`, index)
- `createdBy`: ObjectId (ref `User`, required)
- `createdAt`, `updatedAt`
- **Indexes**: `{ organizationId: 1, status: 1, createdAt: -1 }`, `{ organizationId: 1, hiringManagerId: 1 }`, text index on `{ title: 'text', department: 'text', description: 'text', requiredSkills: 'text' }`

### 2.4 `candidates`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `fullName`: String (required, trimmed)
- `email`: String (required, lowercase, trimmed)
- `phone`: String (normalized)
- `skills`: `[String]` (normalized tokens)
- `experienceYears`: Number (min 0, max 60)
- `currentCompany`: String
- `currentSalary`: Number
- `expectedSalary`: Number
- `noticePeriodDays`: Number (min 0, `0` = immediate)
- `availabilityDate`: Date
- `resume`: `{ fileName: String, storageKey: String, mimeType: String, sizeBytes: Number, uploadedAt: Date }`
- `assignedJobId`: ObjectId (ref `Job`, nullable, index)
- `stage`: Enum `['APPLIED', 'SCREENING', 'SHORTLISTED', 'INTERVIEW', 'TECHNICAL_ROUND', 'HR_ROUND', 'OFFERED', 'HIRED', 'REJECTED']` (default `'APPLIED'`, index)
- `stageHistory`: `[{ fromStage: String | null, toStage: String, changedBy: ObjectId (ref User), reason: String, approvalId: ObjectId (ref PendingAction), changedAt: Date }]`
- `source`: Enum `['MANUAL', 'CSV_IMPORT', 'REFERRAL', 'CAREER_PAGE', 'AGENCY']`
- `recruiterNotes`: `[{ note: String, authorId: ObjectId (ref User), createdAt: Date }]`
- `isArchived`: Boolean (default `false`, index)
- `createdBy`: ObjectId (ref `User`, required)
- `__v`: Number (Mongoose optimistic concurrency version key enabled via `optimisticConcurrency: true`)
- `createdAt`, `updatedAt`
- **Indexes**:
  - Unique partial index `{ organizationId: 1, email: 1 }` with `partialFilterExpression: { isArchived: false }` (prevents silent duplicates for active candidates)
  - `{ organizationId: 1, assignedJobId: 1, stage: 1, isArchived: 1 }`
  - `{ organizationId: 1, skills: 1, experienceYears: 1, noticePeriodDays: 1 }`

### 2.5 `csvImportJobs`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `uploadedBy`: ObjectId (ref `User`, required)
- `fileName`: String (required)
- `assignedJobId`: ObjectId (ref `Job`, nullable)
- `status`: Enum `['UPLOADED', 'MAPPED', 'PREVIEWED', 'COMPLETED', 'FAILED']`
- `columnMapping`: `Record<string, string>`
- `parsedPreview`: Mixed / bounded temporary staging rows (cleaned or TTL-expired after completion)
- `summary`: `{ totalRows: Number, validRows: Number, invalidRows: Number, duplicateRows: Number, importedRows: Number, skippedRows: Number }`
- `rowErrors`: `[{ rowNumber: Number, email: String, status: 'INVALID' | 'DUPLICATE', reasons: [String] }]`
- `createdAt`, `updatedAt`

### 2.6 `documents`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `title`: String (required)
- `originalFileName`: String (required)
- `mimeType`: Enum `['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain']`
- `sizeBytes`: Number (required)
- `storageKey`: String (required)
- `category`: Enum `['POLICY', 'JOB_SPEC', 'INTERVIEW_GUIDE', 'RESUME', 'OTHER']`
- `status`: Enum `['PROCESSING', 'INDEXED', 'FAILED']`
- `errorMessage`: String
- `chunkCount`: Number (default 0)
- `embeddingModel`: String (`'Xenova/all-MiniLM-L6-v2'`)
- `uploadedBy`: ObjectId (ref `User`, required)
- `createdAt`, `updatedAt`

### 2.7 `documentChunks`
- `_id`: ObjectId
- `documentId`: ObjectId (ref `Document`, required, index)
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `chunkId`: String (deterministic `${documentId}:${chunkIndex}`, unique index)
- `chunkIndex`: Number (required)
- `text`: String (required)
- `pageNumber`: Number (nullable when source format lacks pages)
- `embedding`: `[Number]` (384-dimensional float array)
- `createdAt`: Date
- **Atlas Vector Search Index (`document_chunks_vector_index`)**:
  - `fields`: `[{ type: "vector", path: "embedding", numDimensions: 384, similarity: "cosine" }, { type: "filter", path: "organizationId" }, { type: "filter", path: "documentId" }]`

### 2.8 `chatConversations`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `userId`: ObjectId (ref `User`, required, index)
- `title`: String
- `messages`: `[{ role: 'user' | 'assistant', content: String, structuredResponse?: Object, toolsUsed?: [String], createdAt: Date }]`
- `createdAt`, `updatedAt`

### 2.9 `pendingActions`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `conversationId`: ObjectId (ref `ChatConversation`, nullable)
- `actionType`: Enum `['UPDATE_CANDIDATE', 'CHANGE_STAGE']` (required)
- `targetEntityType`: Enum `['Candidate']` (required)
- `targetEntityId`: ObjectId (ref `Candidate`, required, index)
- `targetLabel`: String (e.g., `"Rahul Sharma"`)
- `requestedBy`: ObjectId (ref `User`, required)
- `reason`: String (required)
- `expectedCurrentState`: Mixed (snapshot of fields being mutated + `targetVersion` (`__v`) for stale-state detection)
- `proposedChanges`: Mixed (validated against strict allowlist: `stage`, `skills`, `noticePeriodDays`, `experienceYears`, `expectedSalary`, `currentCompany`, `phone`, `assignedJobId`)
- `status`: Enum `['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'FAILED_CONFLICT']` (default `'PENDING'`, index)
- `expiresAt`: Date (required, e.g. `now + 15 minutes`, index)
- `reviewedBy`: ObjectId (ref `User`, nullable)
- `reviewedAt`: Date
- `reviewNote`: String
- `executionIdempotencyKey`: String (unique sparse index to guarantee single execution)
- `createdAt`, `updatedAt`

### 2.10 `auditLogs` (Append-Only)
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `actorId`: ObjectId (ref `User`, required, index)
- `action`: String (e.g., `CANDIDATE_CREATED`, `STAGE_CHANGED`, `ACTION_APPROVED`, `CSV_IMPORTED`, `DOCUMENT_DELETED`)
- `entityType`: String (`User | Job | Candidate | Document | CsvImportJob | PendingAction`)
- `entityId`: String (required, index)
- `previousState`: Mixed (sanitized, no secrets)
- `newState`: Mixed (sanitized, no secrets)
- `approvalId`: ObjectId (ref `PendingAction`, nullable)
- `requestId`: String (correlation ID from request middleware)
- `createdAt`: Date (immutable; Mongoose pre-hooks block `updateOne`/`findOneAndUpdate`/`deleteOne` at app layer)

### 2.11 `notifications`
- `_id`: ObjectId
- `organizationId`: ObjectId (ref `Organization`, required, index)
- `userId`: ObjectId (ref `User`, required, index)
- `type`: Enum `['ACTION_PROPOSED', 'ACTION_APPROVED', 'ACTION_REJECTED', 'STAGE_CHANGED', 'CSV_COMPLETED', 'DOCUMENT_INDEXED', 'DOCUMENT_FAILED']`
- `title`: String
- `message`: String
- `entityType`: String
- `entityId`: String
- `isRead`: Boolean (default `false`, index)
- `createdAt`: Date

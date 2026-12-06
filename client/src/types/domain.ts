// Two-role system: ADMIN (recruitment platform administrator) and USER (job applicant)
export type UserRole = 'ADMIN' | 'USER';
export type UserStatus = 'ACTIVE' | 'DISABLED';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  organizationId: string;
  organizationName: string;
}

export const CANDIDATE_STAGES = [
  'APPLIED',
  'SCREENING',
  'SHORTLISTED',
  'INTERVIEW',
  'TECHNICAL_ROUND',
  'HR_ROUND',
  'OFFERED',
  'HIRED',
  'REJECTED',
] as const;

export type CandidateStage = (typeof CANDIDATE_STAGES)[number];

export const STAGE_LABELS: Record<CandidateStage, string> = {
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview',
  TECHNICAL_ROUND: 'Technical Round',
  HR_ROUND: 'HR Round',
  OFFERED: 'Offered',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
};

export interface Job {
  _id: string;
  title: string;
  department: string;
  description: string;
  requiredSkills: string[];
  experienceMin: number;
  experienceMax: number;
  employmentType: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP';
  location: string;
  salaryRange: { min: number; max: number; currency: string };
  hiringManagerId?: { _id: string; fullName: string; email: string } | string | null;
  status: 'DRAFT' | 'OPEN' | 'ON_HOLD' | 'CLOSED' | 'ARCHIVED';
  candidateCount?: number;
  closesAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationStatus =
  | 'APPLIED'
  | 'UNDER_REVIEW'
  | 'SHORTLISTED'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEW_COMPLETED'
  | 'SELECTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  APPLIED: 'Applied',
  UNDER_REVIEW: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW_SCHEDULED: 'Interview Scheduled',
  INTERVIEW_COMPLETED: 'Interview Completed',
  SELECTED: 'Selected',
  REJECTED: 'Not Selected',
  WITHDRAWN: 'Withdrawn',
};

export interface Application {
  _id: string;
  organizationId?: string;
  userId?: string;
  candidateId?:
    | string
    | { _id: string; fullName: string; email: string; stage?: string };
  status: ApplicationStatus;
  fullName?: string;
  email?: string;
  phone?: string;
  currentLocation?: string;
  highestEducation?: string;
  college?: string;
  graduationYear?: number;
  employmentStatus?: string;
  linkedInUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  noticePeriodDays?: number;
  expectedSalary?: number;
  experienceYears?: number;
  skills?: string[];
  whyInterested?: string;
  adminNotes?: string;
  resume?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedAt: string;
  };
  coverLetter?: string;
  additionalInfo?: string;
  interviewSchedule?: {
    date: string;
    duration: number;
    location?: string;
    meetingLink?: string;
    interviewers?: string[];
    notes?: string;
    createdAt?: string;
  };
  appliedAt: string;
  createdAt: string;
  updatedAt?: string;
  statusHistory: Array<{
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    changedBy?: { _id?: string; fullName?: string; role?: string } | string;
    reason?: string;
    changedAt: string;
  }>;
  jobId:
    | {
        _id: string;
        title: string;
        department?: string;
        location?: string;
        status?: string;
        employmentType?: string;
        salaryRange?: { min: number; max: number; currency: string };
      }
    | string;
}

export interface ApplicantProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  phone: string;
  headline: string;
  skills: string[];
  experienceYears: number;
  currentCompany: string;
  currentSalary: number | null;
  expectedSalary: number | null;
  noticePeriodDays: number;
  availabilityDate: string | null;
  hasResume: boolean;
  resumeFileName: string | null;
  resumeUploadedAt: string | null;
}

export interface ApplicantSummary {
  total: number;
  byStatus: Record<string, number>;
  active: number;
  interviews: number;
  selected: number;
  rejected: number;
  trend: Array<{ date: string; count: number }>;
  trendRangeDays: number;
  recentApplications: Application[];
}

export interface SavedJob {
  _id: string;
  createdAt: string;
  jobId: Job | null;
}

export interface Candidate {
  _id: string;
  fullName: string;
  email: string;
  phone?: string;
  skills: string[];
  experienceYears: number;
  currentCompany?: string;
  currentSalary?: number;
  expectedSalary?: number;
  noticePeriodDays: number;
  availabilityDate?: string;
  resume?: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedAt: string;
  };
  assignedJobId?: { _id: string; title: string; department?: string } | string | null;
  stage: CandidateStage;
  stageHistory: Array<{
    fromStage: CandidateStage | null;
    toStage: CandidateStage;
    changedBy?: { _id?: string; fullName?: string; role?: string } | string;
    reason?: string;
    approvalId?: string | null;
    changedAt: string;
  }>;
  source: 'MANUAL' | 'CSV_IMPORT' | 'REFERRAL' | 'CAREER_PAGE' | 'AGENCY';
  recruiterNotes: Array<{
    note: string;
    authorId?: { _id?: string; fullName?: string; role?: string } | string;
    createdAt: string;
  }>;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PendingAction {
  _id: string;
  actionType: 'CHANGE_STAGE' | 'UPDATE_CANDIDATE';
  targetEntityType: 'Candidate';
  targetEntityId: string;
  targetLabel: string;
  requestedBy?: { _id?: string; fullName?: string; email?: string; role?: string } | string;
  reviewedBy?: { _id?: string; fullName?: string; email?: string } | string | null;
  reason: string;
  expectedCurrentState: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  status: 'PENDING' | 'EXECUTING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'FAILED_CONFLICT';
  expiresAt: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
}

export interface StructuredSource {
  type: 'candidate' | 'job' | 'application' | 'document' | 'pipeline';
  recordId: string;
  label: string;
  field?: string;
  value?: string | number | string[];
  pageNumber?: number | null;
  chunkId?: string;
  excerpt?: string;
  retrievedAt: string;
}

export interface StructuredAgentResponse {
  answer: string;
  sources: StructuredSource[];
  confidence: 'high' | 'medium' | 'low';
  insufficientEvidence: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

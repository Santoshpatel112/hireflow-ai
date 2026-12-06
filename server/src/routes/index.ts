import { Router } from 'express';
import { getDatabaseStatus } from '../config/database';
import { env } from '../config/env';
import { isGroqConfigured } from '../config/groq';
import aiAgentRoutes from '../modules/ai-agent/aiAgent.routes';
import applicantRoutes from '../modules/applicant/applicant.routes';
import applicationRoutes from '../modules/applications/application.routes';
import approvalRoutes from '../modules/approvals/approval.routes';
import auditLogRoutes from '../modules/audit-logs/auditLog.routes';
import authRoutes from '../modules/auth/auth.routes';
import candidateRoutes from '../modules/candidates/candidate.routes';
import csvImportRoutes from '../modules/csv-import/csvImport.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import documentRoutes from '../modules/documents/document.routes';
import jobRoutes from '../modules/jobs/job.routes';
import notificationRoutes from '../modules/notifications/notification.routes';
import pipelineRoutes from '../modules/pipeline/pipeline.routes';
import userRoutes from '../modules/users/user.routes';
import { getEmbeddingStatus } from '../services/embedding/embedding.service';
import { sendSuccess } from '../utils/apiResponse';

const router = Router();

router.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    service: 'hireflow-ai-server',
    timestamp: new Date().toISOString(),
    db: getDatabaseStatus(),
    groqConfigured: isGroqConfigured(),
    vectorSearchMode: env.VECTOR_SEARCH_ENABLED ? 'atlas' : 'local_cosine_fallback',
    embeddingModel: env.EMBEDDING_MODEL,
    embeddingStatus: getEmbeddingStatus(),
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/jobs', jobRoutes);
router.use('/candidates', candidateRoutes);
router.use('/applicant', applicantRoutes);
router.use('/applications', applicationRoutes);
router.use('/pipeline', pipelineRoutes);
router.use('/csv-imports', csvImportRoutes);
router.use('/documents', documentRoutes);
router.use('/ai', aiAgentRoutes);
router.use('/approvals', approvalRoutes);
router.use('/audit-logs', auditLogRoutes);
router.use('/notifications', notificationRoutes);
router.use('/dashboard', dashboardRoutes);

export default router;

import { NextFunction, Request, Response, Router } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/apiResponse';
import { PendingActionModel } from '../approvals/pendingAction.model';
import { AuditLogModel } from '../audit-logs/auditLog.model';
import { CANDIDATE_STAGES, CandidateModel } from '../candidates/candidate.model';
import { CsvImportJobModel } from '../csv-import/csvImport.model';
import { DocumentModel } from '../documents/document.model';
import { JobModel } from '../jobs/job.model';

const router = Router();
router.use(authenticate);

router.get('/overview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.auth!.organizationId);
    const isHm = req.auth!.role === 'HIRING_MANAGER';
    const userId = new mongoose.Types.ObjectId(req.auth!.userId);

    const jobFilter: Record<string, unknown> = { organizationId: orgId };
    if (isHm) {
      jobFilter.hiringManagerId = userId;
    }

    const scopedJobs = await JobModel.find(jobFilter).select('_id status title department').lean();
    const scopedJobIds = scopedJobs.map((j) => j._id);

    const candidateFilter: Record<string, unknown> = {
      organizationId: orgId,
      isArchived: false,
    };
    if (isHm) {
      candidateFilter.assignedJobId = { $in: scopedJobIds };
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      stageCountsAgg,
      applicationsOverTimeAgg,
      jobWiseAgg,
      recentCandidates,
      openJobs,
      pendingApprovals,
      recentActivity,
      recentImports,
    ] = await Promise.all([
      CandidateModel.aggregate<{ _id: string; count: number }>([
        { $match: candidateFilter },
        { $group: { _id: '$stage', count: { $sum: 1 } } },
      ]),
      CandidateModel.aggregate<{ _id: string; count: number }>([
        { $match: { ...candidateFilter, createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      CandidateModel.aggregate<{ _id: mongoose.Types.ObjectId | null; count: number }>([
        { $match: candidateFilter },
        { $group: { _id: '$assignedJobId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      CandidateModel.find(candidateFilter)
        .sort({ createdAt: -1 })
        .limit(6)
        .select('fullName email stage experienceYears noticePeriodDays assignedJobId createdAt')
        .populate('assignedJobId', 'title')
        .lean(),
      JobModel.find({ ...jobFilter, status: 'OPEN' })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('title department location employmentType status createdAt')
        .lean(),
      PendingActionModel.find({
        organizationId: orgId,
        status: 'PENDING',
        expiresAt: { $gt: new Date() },
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('requestedBy', 'fullName')
        .lean(),
      AuditLogModel.find({ organizationId: orgId })
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('actorId', 'fullName role')
        .lean(),
      CsvImportJobModel.find({ organizationId: orgId })
        .sort({ createdAt: -1 })
        .limit(5)
        .select('fileName status summary createdAt')
        .lean(),
    ]);

    const stageMap = new Map(stageCountsAgg.map((s) => [s._id, s.count]));
    const stageDistribution = CANDIDATE_STAGES.map((stage) => ({
      stage,
      count: stageMap.get(stage) ?? 0,
    }));

    const totalCandidates = stageDistribution.reduce((acc, s) => acc + s.count, 0);
    const totalJobs = scopedJobs.filter((j) => j.status !== 'ARCHIVED').length;
    const activeJobs = scopedJobs.filter((j) => j.status === 'OPEN').length;
    const shortlisted = stageMap.get('SHORTLISTED') ?? 0;
    const inInterviews =
      (stageMap.get('INTERVIEW') ?? 0) +
      (stageMap.get('TECHNICAL_ROUND') ?? 0) +
      (stageMap.get('HR_ROUND') ?? 0);
    const offered = stageMap.get('OFFERED') ?? 0;
    const hired = stageMap.get('HIRED') ?? 0;
    const rejected = stageMap.get('REJECTED') ?? 0;

    const jobTitleMap = new Map(scopedJobs.map((j) => [j._id.toString(), j.title]));
    const jobDistribution = jobWiseAgg.map((row) => ({
      jobId: row._id ? row._id.toString() : 'unassigned',
      title: row._id ? jobTitleMap.get(row._id.toString()) ?? 'Unknown Job' : 'Unassigned',
      count: row.count,
    }));

    const funnelStages = [
      'APPLIED',
      'SCREENING',
      'SHORTLISTED',
      'INTERVIEW',
      'TECHNICAL_ROUND',
      'HR_ROUND',
      'OFFERED',
      'HIRED',
    ];
    const pipelineFunnel = funnelStages.map((stage) => ({
      stage,
      count: stageMap.get(stage) ?? 0,
    }));

    sendSuccess(res, {
      kpis: {
        totalJobs,
        activeJobs,
        totalCandidates,
        shortlistedCandidates: shortlisted,
        candidatesInInterviews: inInterviews,
        offersReleased: offered,
        hiredCandidates: hired,
        rejectedCandidates: rejected,
      },
      charts: {
        stageDistribution,
        pipelineFunnel,
        applicationsOverTime: applicationsOverTimeAgg.map((a) => ({
          date: a._id,
          count: a.count,
        })),
        jobDistribution,
      },
      lists: {
        recentCandidates,
        openJobs,
        pendingApprovals,
        recentActivity,
        recentImports,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length < 2) {
      sendSuccess(res, { jobs: [], candidates: [], documents: [] });
      return;
    }

    const orgId = new mongoose.Types.ObjectId(req.auth!.organizationId);
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const isHm = req.auth!.role === 'HIRING_MANAGER';
    const userId = new mongoose.Types.ObjectId(req.auth!.userId);

    const jobFilter: Record<string, unknown> = {
      organizationId: orgId,
      status: { $ne: 'ARCHIVED' },
      $or: [{ title: regex }, { department: regex }, { requiredSkills: regex }],
    };
    if (isHm) {
      jobFilter.hiringManagerId = userId;
    }

    const candidateFilter: Record<string, unknown> = {
      organizationId: orgId,
      isArchived: false,
      $or: [{ fullName: regex }, { email: regex }, { skills: regex }, { currentCompany: regex }],
    };
    if (isHm) {
      const hmJobs = await JobModel.find({ organizationId: orgId, hiringManagerId: userId })
        .select('_id')
        .lean();
      candidateFilter.assignedJobId = { $in: hmJobs.map((j) => j._id) };
    }

    const [jobs, candidates, documents] = await Promise.all([
      JobModel.find(jobFilter).limit(5).select('title department status').lean(),
      CandidateModel.find(candidateFilter).limit(5).select('fullName email stage').lean(),
      DocumentModel.find({
        organizationId: orgId,
        $or: [{ title: regex }, { originalFileName: regex }],
      })
        .limit(5)
        .select('title category status')
        .lean(),
    ]);

    sendSuccess(res, { jobs, candidates, documents });
  } catch (err) {
    next(err);
  }
});

export default router;

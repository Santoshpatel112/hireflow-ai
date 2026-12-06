import { NextFunction, Request, Response, Router } from 'express';
import mongoose from 'mongoose';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/authorize';
import { sendSuccess } from '../../utils/apiResponse';
import { PendingActionModel } from '../approvals/pendingAction.model';
import { AuditLogModel } from '../audit-logs/auditLog.model';
import { CANDIDATE_STAGES, CandidateModel } from '../candidates/candidate.model';
import { CsvImportJobModel } from '../csv-import/csvImport.model';
import { DocumentModel } from '../documents/document.model';
import { JobModel } from '../jobs/job.model';
import { APPLICATION_STATUSES, ApplicationModel } from '../applications/application.model';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/overview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = new mongoose.Types.ObjectId(req.auth!.organizationId);

    const jobFilter: Record<string, unknown> = { organizationId: orgId };
    // In the 2-role system ADMIN sees all jobs in the organization.

    const scopedJobs = await JobModel.find(jobFilter).select('_id status title department').lean();

    const candidateFilter: Record<string, unknown> = {
      organizationId: orgId,
      isArchived: false,
    };
    // ADMIN sees all candidates

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const requestedRange = Number(req.query.rangeDays);
    const applicationRangeDays = [7, 30, 90].includes(requestedRange) ? requestedRange : 30;
    const applicationTrendStart = new Date(
      Date.now() - applicationRangeDays * 24 * 60 * 60 * 1000,
    );

    const [
      stageCountsAgg,
      applicationsOverTimeAgg,
      jobWiseAgg,
      recentCandidates,
      openJobs,
      pendingApprovals,
      recentActivity,
      recentImports,
      applicationStatusAgg,
      applicationTrendAgg,
      applicationJobAgg,
      applicationTotal,
      applicationsToday,
      applicationsThisWeek,
      recentApplications,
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
      ApplicationModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: orgId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      ApplicationModel.aggregate<{ _id: string; count: number }>([
        { $match: { organizationId: orgId, appliedAt: { $gte: applicationTrendStart } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$appliedAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      ApplicationModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
        { $match: { organizationId: orgId } },
        { $group: { _id: '$jobId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      ApplicationModel.countDocuments({ organizationId: orgId }),
      ApplicationModel.countDocuments({
        organizationId: orgId,
        appliedAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      }),
      ApplicationModel.countDocuments({
        organizationId: orgId,
        appliedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      }),
      ApplicationModel.find({ organizationId: orgId })
        .sort({ appliedAt: -1 })
        .limit(6)
        .select('-resume.storageKey')
        .populate('jobId', 'title department')
        .populate('candidateId', 'fullName email phone experienceYears skills noticePeriodDays')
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
    const applicationStatusMap = new Map(
      applicationStatusAgg.map((row) => [row._id, row.count]),
    );
    const applicationStatusDistribution = APPLICATION_STATUSES.map((status) => ({
      status,
      count: applicationStatusMap.get(status) ?? 0,
    }));
    const applicationJobDistribution = applicationJobAgg.map((row) => ({
      jobId: row._id.toString(),
      title: jobTitleMap.get(row._id.toString()) ?? 'Unknown Job',
      count: row.count,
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
        totalApplications: applicationTotal,
        applicationsToday,
        applicationsThisWeek,
        underReviewApplications: applicationStatusMap.get('UNDER_REVIEW') ?? 0,
        shortlistedApplications: applicationStatusMap.get('SHORTLISTED') ?? 0,
        interviewApplications:
          (applicationStatusMap.get('INTERVIEW_SCHEDULED') ?? 0) +
          (applicationStatusMap.get('INTERVIEW_COMPLETED') ?? 0),
        selectedApplications: applicationStatusMap.get('SELECTED') ?? 0,
        rejectedApplications: applicationStatusMap.get('REJECTED') ?? 0,
      },
      charts: {
        stageDistribution,
        pipelineFunnel,
        applicationsOverTime: applicationsOverTimeAgg.map((a) => ({
          date: a._id,
          count: a.count,
        })),
        applicationTrend: applicationTrendAgg.map((a) => ({
          date: a._id,
          count: a.count,
        })),
        applicationRangeDays,
        applicationStatusDistribution,
        applicationJobDistribution,
        jobDistribution,
      },
      lists: {
        recentCandidates,
        recentApplications,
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

    const jobFilter: Record<string, unknown> = {
      organizationId: orgId,
      status: { $ne: 'ARCHIVED' },
      $or: [{ title: regex }, { department: regex }, { requiredSkills: regex }],
    };
    // In the 2-role system ADMIN sees all jobs.

    const candidateFilter: Record<string, unknown> = {
      organizationId: orgId,
      isArchived: false,
      $or: [{ fullName: regex }, { email: regex }, { skills: regex }, { currentCompany: regex }],
    };
    // ADMIN sees all candidates.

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

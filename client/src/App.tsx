import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ApprovalsPage } from '@/components/approvals/ApprovalsPage';
import { DashboardPage } from '@/components/dashboard/DashboardPage';
import { AppShell } from '@/components/layout/AppShell';
import { ApplicantShell } from '@/components/layout/ApplicantShell';
import { PipelinePage } from '@/components/pipeline/PipelinePage';
import { Skeleton } from '@/components/ui/feedback';
import { AiAssistantPage } from '@/features/ai-assistant/AiAssistantPage';
import { ApplicantDashboardPage } from '@/features/applicant/ApplicantDashboardPage';
import { ApplicantProfilePage } from '@/features/applicant/ApplicantProfilePage';
import { ApplicantSettingsPage } from '@/features/applicant/ApplicantSettingsPage';
import { CareerAssistantPage } from '@/features/applicant/CareerAssistantPage';
import { ExploreJobDetailPage } from '@/features/applicant/ExploreJobDetailPage';
import { ExploreJobsPage } from '@/features/applicant/ExploreJobsPage';
import { ApplicationsPage } from '@/features/applications/ApplicationsPage';
import { FloatingAssistant } from '@/features/assistant/FloatingAssistant';
import { MyApplicationsPage } from '@/features/applicant/MyApplicationsPage';
import { SavedJobsPage } from '@/features/applicant/SavedJobsPage';
import { AuditLogsPage } from '@/features/audit/AuditLogsPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { CandidateDetailPage } from '@/features/candidates/CandidateDetailPage';
import { CandidatesPage } from '@/features/candidates/CandidatesPage';
import { CsvImportPage } from '@/features/csv-import/CsvImportPage';
import { DocumentsPage } from '@/features/documents/DocumentsPage';
import { JobDetailPage } from '@/features/jobs/JobDetailPage';
import { JobsPage } from '@/features/jobs/JobsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { ThemeProvider } from '@/hooks/useTheme';
import { UserRole } from '@/types/domain';

function homePathForRole(role: UserRole): string {
  return role === 'ADMIN' ? '/dashboard' : '/applicant';
}

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <Skeleton className="h-48 w-full max-w-md" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={homePathForRole(user.role)} replace />;
  }

  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (user) return <Navigate to={homePathForRole(user.role)} replace />;
  return <>{children}</>;
}

function RoleShell() {
  const { user } = useAuth();
  return (
    <>
      {user?.role === 'ADMIN' ? <AppShell /> : <ApplicantShell />}
      <FloatingAssistant />
    </>
  );
}

function SettingsByRole() {
  const { user } = useAuth();
  return user?.role === 'ADMIN' ? <SettingsPage /> : <ApplicantSettingsPage />;
}

function HomeRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homePathForRole(user.role)} replace />;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
          <h1 className="text-xl font-extrabold text-[var(--text-primary)]">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            An unexpected rendering error occurred. Reload to restore your workspace.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-full bg-[#D32A43] px-5 py-2 text-xs font-semibold text-white hover:bg-[#b82037]"
          >
            Reload Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <LoginPage />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicOnlyRoute>
                    <RegisterPage />
                  </PublicOnlyRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <RoleShell />
                  </ProtectedRoute>
                }
              >
                {/* ADMIN routes */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/jobs"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <JobsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/jobs/:id"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <JobDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/applications"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <ApplicationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/candidates"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <CandidatesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/candidates/:id"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <CandidateDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/pipeline"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <PipelinePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/csv-imports"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <CsvImportPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/documents"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <DocumentsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/ai-assistant"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <AiAssistantPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/approvals"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <ApprovalsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/audit-logs"
                  element={
                    <ProtectedRoute allowedRoles={['ADMIN']}>
                      <AuditLogsPage />
                    </ProtectedRoute>
                  }
                />

                {/* USER (applicant) routes */}
                <Route
                  path="/applicant"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <ApplicantDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/explore-jobs"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <ExploreJobsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/explore-jobs/:id"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <ExploreJobDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/my-applications"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <MyApplicationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/saved-jobs"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <SavedJobsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <ApplicantProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/career-assistant"
                  element={
                    <ProtectedRoute allowedRoles={['USER']}>
                      <CareerAssistantPage />
                    </ProtectedRoute>
                  }
                />

                {/* Shared */}
                <Route path="/settings" element={<SettingsByRole />} />
              </Route>

              <Route path="*" element={<HomeRedirect />} />
            </Routes>
          </BrowserRouter>
          <Toaster position="top-right" richColors />
        </AuthProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;

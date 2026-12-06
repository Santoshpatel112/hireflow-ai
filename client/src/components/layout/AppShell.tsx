import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Bot,
  Briefcase,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  History,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { Badge } from '@/components/ui/badge';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: Array<'ADMIN' | 'USER'>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/applications', label: 'Applications', icon: FileText, roles: ['ADMIN'] },
  { to: '/candidates', label: 'Candidates', icon: Users },
  { to: '/pipeline', label: 'Recruitment Pipeline', icon: Kanban },
  { to: '/csv-imports', label: 'CSV Imports', icon: FileSpreadsheet, roles: ['ADMIN'] },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
  { to: '/approvals', label: 'Action Approvals', icon: ShieldCheck },
  { to: '/audit-logs', label: 'Audit Logs', icon: History, roles: ['ADMIN'] },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  jobs: 'Jobs',
  applications: 'Applications',
  candidates: 'Candidates',
  pipeline: 'Recruitment Pipeline',
  'csv-imports': 'CSV Imports',
  documents: 'Documents',
  'ai-assistant': 'AI Assistant',
  approvals: 'Action Approvals',
  'audit-logs': 'Audit Logs',
  settings: 'Settings',
};

interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface GlobalSearchResult {
  jobs: Array<{ _id: string; title: string; department: string; status: string }>;
  candidates: Array<{ _id: string; fullName: string; email: string; stage: string }>;
  documents: Array<{ _id: string; title: string; category: string; status: string }>;
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await apiRequest<{ items: NotificationItem[]; unreadCount: number }>(
        '/notifications',
      );
      return res.data;
    },
    refetchInterval: 30_000,
  });

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ['approvals', 'pending-count'],
    queryFn: async () => {
      const res = await apiRequest<Array<{ _id: string }>>('/approvals?status=PENDING');
      return res.data.length;
    },
    refetchInterval: 30_000,
  });

  const { data: searchResults } = useQuery({
    queryKey: ['global-search', searchQuery],
    queryFn: async () => {
      const res = await apiRequest<GlobalSearchResult>(
        `/dashboard/search?q=${encodeURIComponent(searchQuery)}`,
      );
      return res.data;
    },
    enabled: searchQuery.trim().length >= 2,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role)),
  );

  const pathParts = location.pathname.split('/').filter(Boolean);
  const breadcrumbs = pathParts.map((part, idx) => ({
    label: ROUTE_TITLES[part] ?? (part.length > 16 ? 'Details' : part),
    to: `/${pathParts.slice(0, idx + 1).join('/')}`,
  }));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#1D0B1D]/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-all duration-200 lg:static',
          collapsed ? 'lg:w-20' : 'lg:w-64',
          mobileMenuOpen ? 'w-64 translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-hairline)] px-4">
          <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#280B27] text-white font-extrabold text-sm shadow-sm">
              HF
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-base font-extrabold tracking-tight text-[var(--brand-plum)]">
                    HireFlow
                  </span>
                  <span className="rounded-full bg-[#D32A43] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    AI
                  </span>
                </div>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {user?.organizationName ?? 'Enterprise ATS'}
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-[#280B27] text-white shadow-sm dark:bg-[#D32A43]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]',
                  )
                }
              >
                <span className="flex items-center gap-3 overflow-hidden">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.to === '/approvals' && pendingCount > 0 && (
                  <span className="rounded-full bg-[#D32A43] px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="m-3 rounded-2xl defitex-gradient-banner p-4 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-200">
              Human-in-the-Loop
            </p>
            <p className="mt-1 text-xs leading-relaxed text-white/90">
              AI proposals require verified recruiter or hiring manager sign-off.
            </p>
            <Link
              to="/ai-assistant"
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/25"
            >
              Open AI Assistant
            </Link>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-3 backdrop-blur-sm sm:gap-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-xl border border-[var(--border-hairline)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-sm sm:flex">
              <Link
                to="/dashboard"
                className="font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                HireFlow
              </Link>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.to}>
                  <span className="text-[var(--text-muted)]">/</span>
                  {idx === breadcrumbs.length - 1 ? (
                    <span className="font-semibold text-[var(--text-primary)]">{crumb.label}</span>
                  ) : (
                    <Link
                      to={crumb.to}
                      className="font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {crumb.label}
                    </Link>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            {/* Global Search */}
            <div ref={searchRef} className="relative w-36 min-w-0 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                aria-label="Global search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search jobs, candidates, docs..."
                className="h-9 w-full rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#D32A43] focus:outline-none"
              />
              {searchOpen && searchQuery.trim().length >= 2 && searchResults && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#D32A43]">
                    Search Results
                  </p>
                  <div className="max-h-80 space-y-3 overflow-y-auto text-xs">
                    {searchResults.candidates.length === 0 &&
                      searchResults.jobs.length === 0 &&
                      searchResults.documents.length === 0 && (
                        <p className="py-4 text-center text-[var(--text-muted)]">
                          No matching records found.
                        </p>
                      )}
                    {searchResults.candidates.length > 0 && (
                      <div>
                        <p className="mb-1 font-semibold text-[var(--text-muted)]">Candidates</p>
                        {searchResults.candidates.map((c) => (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/candidates/${c._id}`);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <span className="font-semibold text-[var(--text-primary)]">
                              {c.fullName}
                            </span>
                            <Badge>{c.stage}</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.jobs.length > 0 && (
                      <div>
                        <p className="mb-1 font-semibold text-[var(--text-muted)]">Jobs</p>
                        {searchResults.jobs.map((j) => (
                          <button
                            key={j._id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/jobs/${j._id}`);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <span className="font-semibold text-[var(--text-primary)]">
                              {j.title}
                            </span>
                            <Badge variant="crimson">{j.status}</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.documents.length > 0 && (
                      <div>
                        <p className="mb-1 font-semibold text-[var(--text-muted)]">Documents</p>
                        {searchResults.documents.map((d) => (
                          <button
                            key={d._id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate('/documents');
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <span className="font-semibold text-[var(--text-primary)]">
                              {d.title}
                            </span>
                            <Badge variant="info">{d.category}</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Open notifications"
                aria-expanded={notifOpen}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                <Bell className="h-4 w-4" />
                {(notifData?.unreadCount ?? 0) > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D32A43] px-1 text-[10px] font-bold text-white">
                    {notifData!.unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#D32A43]">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => markAllReadMutation.mutate()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[#D32A43]"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {(!notifData?.items || notifData.items.length === 0) && (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        You are all caught up.
                      </p>
                    )}
                    {notifData?.items.map((n) => (
                      <button
                        key={n._id}
                        type="button"
                        onClick={() => markReadMutation.mutate(n._id)}
                        className={cn(
                          'w-full rounded-xl p-2.5 text-left text-xs transition',
                          n.isRead
                            ? 'bg-transparent text-[var(--text-secondary)]'
                            : 'bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]',
                        )}
                      >
                        <p className="font-semibold">{n.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {n.message}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                aria-expanded={profileOpen}
                className="flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1 pl-1.5 pr-3 text-left hover:bg-[var(--bg-surface-subtle)]"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#280B27] text-xs font-bold text-white">
                  {user?.fullName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="hidden sm:block">
                  <p className="text-xs font-semibold leading-tight text-[var(--text-primary)]">
                    {user?.fullName}
                  </p>
                  <p className="text-[10px] font-medium text-[var(--text-muted)]">{user?.role}</p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 shadow-xl">
                  <div className="border-b border-[var(--border-hairline)] px-3 py-2">
                    <p className="text-xs font-bold text-[var(--text-primary)]">{user?.fullName}</p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{user?.email}</p>
                  </div>
                  <Link
                    to="/settings"
                    onClick={() => setProfileOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Settings & Team
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#D32A43] hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

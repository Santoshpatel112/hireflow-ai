import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Moon, Plus, Sun, Users } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { apiRequest, ApiError } from '@/lib/api';
import { UserRole, UserStatus } from '@/types/domain';

interface OrgUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Name required'),
  email: z.string().trim().email('Valid email required'),
  password: z.string().min(8, 'Minimum 8 characters'),
  role: z.enum(['ADMIN', 'RECRUITER', 'HIRING_MANAGER', 'VIEWER']),
});

type CreateUserValues = z.infer<typeof createUserSchema>;

export function SettingsPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';
  const [modalOpen, setModalOpen] = useState(false);

  const { data: orgUsers = [] } = useQuery({
    queryKey: ['org-users'],
    queryFn: async () => (await apiRequest<OrgUser[]>('/users?limit=100')).data,
    enabled: Boolean(isAdmin),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: 'RECRUITER' },
  });

  const createUserMutation = useMutation({
    mutationFn: (values: CreateUserValues) =>
      apiRequest('/users', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      toast.success('Team member added');
      setModalOpen(false);
      reset();
      void queryClient.invalidateQueries({ queryKey: ['org-users'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create user');
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      id,
      role,
      status,
    }: {
      id: string;
      role?: UserRole;
      status?: UserStatus;
    }) =>
      apiRequest(`/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, status }),
      }),
    onSuccess: () => {
      toast.success('User permissions updated');
      void queryClient.invalidateQueries({ queryKey: ['org-users'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update user');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Workspace Preferences
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Settings & Team Access</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Configure appearance preferences and manage organization RBAC members.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your Profile & Organization</CardTitle>
            <CardDescription>Verified session identity</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Full Name</span>
              <span className="font-bold">{user?.fullName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Email</span>
              <span className="font-medium">{user?.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Organization</span>
              <span className="font-bold">{user?.organizationName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Assigned Role</span>
              <Badge variant="crimson">{user?.role}</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Theme & Appearance</CardTitle>
            <CardDescription>
              Switch between Defitex Light Corporate and Dark Plum modes
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <div className="text-sm">
              <p className="font-bold">Current Theme: {theme === 'light' ? 'Light' : 'Dark'}</p>
              <p className="text-xs text-[var(--text-muted)]">
                Saved automatically to browser preferences
              </p>
            </div>
            <Button variant="outline" onClick={toggleTheme}>
              {theme === 'light' ? (
                <>
                  <Moon className="h-4 w-4" /> Enable Dark Mode
                </>
              ) : (
                <>
                  <Sun className="h-4 w-4" /> Enable Light Mode
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {isAdmin && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#D32A43]" />
                Organization Team & Role Management
              </CardTitle>
              <CardDescription>
                Role-based permissions are strictly enforced on the backend.
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Member
            </Button>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-hairline)] text-xs font-semibold uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-3 pr-4">User</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {orgUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <p className="font-bold">{u.fullName}</p>
                        <p className="text-xs text-[var(--text-muted)]">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Role for ${u.fullName}`}
                          value={u.role}
                          disabled={u.id === user?.id}
                          onChange={(e) =>
                            updateUserMutation.mutate({
                              id: u.id,
                              role: e.target.value as UserRole,
                            })
                          }
                          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="RECRUITER">RECRUITER</option>
                          <option value="HIRING_MANAGER">HIRING_MANAGER</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge variant={u.status === 'ACTIVE' ? 'success' : 'danger'}>
                          {u.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        {u.id !== user?.id && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateUserMutation.mutate({
                                id: u.id,
                                status: u.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                              })
                            }
                          >
                            {u.status === 'ACTIVE' ? 'Disable' : 'Activate'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Organization Member"
        description="Provision a new team account with explicit RBAC role."
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={handleSubmit((v) => createUserMutation.mutate(v))}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name</label>
            <Input {...register('fullName')} placeholder="Arjun Kapoor" />
            {errors.fullName && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.fullName.message}</p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Email</label>
            <Input type="email" {...register('email')} placeholder="arjun@company.com" />
            {errors.email && <p className="mt-1 text-xs text-[#D32A43]">{errors.email.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Temporary Password</label>
            <Input type="password" {...register('password')} placeholder="Min 8 characters" />
            {errors.password && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.password.message}</p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Role</label>
            <select
              {...register('role')}
              className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="RECRUITER">RECRUITER</option>
              <option value="HIRING_MANAGER">HIRING_MANAGER</option>
              <option value="VIEWER">VIEWER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createUserMutation.isPending}>
              {createUserMutation.isPending ? 'Creating...' : 'Create User'}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

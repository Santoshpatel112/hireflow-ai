import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { AuthBrandLayout } from './AuthBrandLayout';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid work email'),
  password: z.string().min(1, 'Password is required'),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const emailId = useId();
  const passwordId = useId();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginValues) => {
    setServerError('');
    try {
      await login(values);
      toast.success('Welcome back to HireFlow AI');
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to sign in';
      setServerError(msg);
    }
  };

  return (
    <AuthBrandLayout>
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">Sign In</p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Access your recruitment workspace
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          New organization?{' '}
          <Link to="/register" className="font-semibold text-[#D32A43] hover:underline">
            Create workspace
          </Link>
        </p>

        {serverError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label
              htmlFor={emailId}
              className="mb-1.5 block text-xs font-semibold text-[var(--text-primary)]"
            >
              Work Email
            </label>
            <Input
              id={emailId}
              type="email"
              autoComplete="email"
              placeholder="priya@company.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? `${emailId}-err` : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id={`${emailId}-err`} className="mt-1 text-xs text-[#D32A43]">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={passwordId}
              className="mb-1.5 block text-xs font-semibold text-[var(--text-primary)]"
            >
              Password
            </label>
            <Input
              id={passwordId}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? `${passwordId}-err` : undefined}
              {...register('password')}
            />
            {errors.password && (
              <p id={`${passwordId}-err`} className="mt-1 text-xs text-[#D32A43]">
                {errors.password.message}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Sign In'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        {import.meta.env.DEV && (
          <div className="mt-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Dev Seed Account Quick Fill
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setValue('email', 'admin@hireflow.demo');
                  setValue('password', 'DemoPass123!');
                }}
              >
                Admin Demo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setValue('email', 'recruiter@hireflow.demo');
                  setValue('password', 'DemoPass123!');
                }}
              >
                Recruiter Demo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setValue('email', 'viewer@hireflow.demo');
                  setValue('password', 'DemoPass123!');
                }}
              >
                Viewer Demo
              </Button>
            </div>
          </div>
        )}
      </div>
    </AuthBrandLayout>
  );
}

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

const registerSchema = z.object({
  organizationName: z.string().trim().min(2, 'Organization name must be at least 2 characters'),
  fullName: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Enter a valid work email'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Include at least one letter')
    .regex(/[0-9]/, 'Include at least one number'),
});

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');

  const orgId = useId();
  const nameId = useId();
  const emailId = useId();
  const passwordId = useId();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterValues) => {
    setServerError('');
    try {
      await registerUser(values);
      toast.success('Workspace created successfully');
      navigate('/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Unable to register');
    }
  };

  return (
    <AuthBrandLayout>
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          Get Started
        </p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Create your HireFlow AI workspace
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#D32A43] hover:underline">
            Sign in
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
            <label htmlFor={orgId} className="mb-1.5 block text-xs font-semibold">
              Organization Name
            </label>
            <Input
              id={orgId}
              placeholder="Defitex Talent Solutions"
              aria-invalid={Boolean(errors.organizationName)}
              {...register('organizationName')}
            />
            {errors.organizationName && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.organizationName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor={nameId} className="mb-1.5 block text-xs font-semibold">
              Full Name
            </label>
            <Input
              id={nameId}
              placeholder="Priya Nair"
              aria-invalid={Boolean(errors.fullName)}
              {...register('fullName')}
            />
            {errors.fullName && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.fullName.message}</p>
            )}
          </div>

          <div>
            <label htmlFor={emailId} className="mb-1.5 block text-xs font-semibold">
              Work Email
            </label>
            <Input
              id={emailId}
              type="email"
              placeholder="priya@company.com"
              aria-invalid={Boolean(errors.email)}
              {...register('email')}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor={passwordId} className="mb-1.5 block text-xs font-semibold">
              Password
            </label>
            <Input
              id={passwordId}
              type="password"
              placeholder="Minimum 8 chars with letter & number"
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-[#D32A43]">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
            {isSubmitting ? 'Creating workspace...' : 'Create Workspace'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </AuthBrandLayout>
  );
}

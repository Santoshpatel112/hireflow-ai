import React, { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, setCsrfToken } from '@/lib/api';
import { AuthUser } from '@/types/domain';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (payload: { email: string; password: string }) => Promise<AuthUser>;
  register: (payload: {
    organizationName: string;
    fullName: string;
    email: string;
    password: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data: user = null, isLoading } = useQuery<AuthUser | null>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/auth/me');
        setCsrfToken(res.data.csrfToken);
        return res.data.user;
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const loginMutation = useMutation({
    mutationFn: async (payload: { email: string; password: string }) => {
      const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCsrfToken(res.data.csrfToken);
      return res.data.user;
    },
    onSuccess: (u) => {
      queryClient.setQueryData(['auth', 'me'], u);
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (payload: {
      organizationName: string;
      fullName: string;
      email: string;
      password: string;
    }) => {
      const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCsrfToken(res.data.csrfToken);
      return res.data.user;
    },
    onSuccess: (u) => {
      queryClient.setQueryData(['auth', 'me'], u);
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await apiRequest('/auth/logout', { method: 'POST' });
      setCsrfToken('');
    },
    onSuccess: () => {
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.clear();
    },
  });

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login: loginMutation.mutateAsync,
        register: registerMutation.mutateAsync,
        logout: logoutMutation.mutateAsync,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

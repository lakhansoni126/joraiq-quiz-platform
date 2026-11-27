'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError, Profile, Role } from './api';
import { supabase } from './supabase';

interface AuthState {
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      setProfile(data.session ? await api<Profile>('/me') : null);
    } catch (e) {
      setProfile(null);
      // a 401 just means "signed out"; anything else is worth showing
      if (!(e instanceof ApiError && e.status === 401)) setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  return <AuthContext.Provider value={{ profile, loading, error, refresh, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function homeFor(role: Role) {
  return role === 'teacher' ? '/teacher' : '/student';
}

/**
 * Client-side gate for a page. Redirects signed-out users to /login and
 * users with the wrong role to their own dashboard. The API enforces the
 * same rules, so this is only for navigation.
 */
export function RequireRole({ role, children }: { role?: Role; children: React.ReactNode }) {
  const { profile, loading, error } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading || error) return;
    if (!profile) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (role && profile.role !== role) router.replace(homeFor(profile.role));
  }, [profile, loading, error, role, router, pathname]);

  if (error) {
    return <div className="mx-auto mt-16 max-w-md rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  }
  if (loading || !profile || (role && profile.role !== role)) {
    return (
      <div className="flex justify-center py-24">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />
      </div>
    );
  }
  return <>{children}</>;
}

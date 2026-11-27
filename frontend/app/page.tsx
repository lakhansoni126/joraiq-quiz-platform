'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ErrorBox, Spinner } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';

/** Sends the user to their dashboard, or to login. */
export default function Home() {
  const { profile, loading, error, refresh } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading || error) return;
    router.replace(profile ? homeFor(profile.role) : '/login');
  }, [profile, loading, error, router]);

  return error ? <ErrorBox message={error} onRetry={refresh} /> : <Spinner />;
}

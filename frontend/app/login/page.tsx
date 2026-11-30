'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PasswordInput } from '@/components/password';
import { Button, Card, ErrorBox } from '@/components/ui';
import { homeFor, REGISTERED_EMAIL_KEY, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

function LoginForm() {
  const { profile, loading, refresh } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const justRegistered = params.get('registered') === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // coming from sign-up: prefill the email so only the password is left
  useEffect(() => {
    if (!justRegistered) return;
    try {
      const saved = sessionStorage.getItem(REGISTERED_EMAIL_KEY);
      if (saved) {
        setEmail(saved);
        sessionStorage.removeItem(REGISTERED_EMAIL_KEY);
        document.getElementById('password')?.focus();
      }
    } catch {
      // storage blocked: the user types the email
    }
  }, [justRegistered]);

  // role-based redirect once the profile is known
  useEffect(() => {
    if (!loading && profile) {
      const home = homeFor(profile.role);
      router.replace(next && next.startsWith(home) ? next : home);
    }
  }, [profile, loading, next, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(/invalid login credentials/i.test(error.message) ? 'Wrong email or password.' : error.message);
      setSubmitting(false);
      return;
    }
    await refresh();
    setSubmitting(false);
  }

  return (
    <div className="mx-auto mt-8 max-w-sm">
      <h1 className="mb-1 text-2xl font-semibold">Log in</h1>
      <p className="mb-6 text-sm text-slate-500">Teachers and students use the same login.</p>
      {justRegistered && (
        <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700" role="status">
          Account created. Log in with your new password.
        </p>
      )}
      <Card>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <PasswordInput id="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <ErrorBox message={error} />}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-slate-500">
        No account?{' '}
        <Link href="/register" className="font-medium text-brand-600 hover:underline">
          Register
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

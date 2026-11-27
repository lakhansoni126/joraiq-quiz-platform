'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Card, cx, ErrorBox } from '@/components/ui';
import { Role } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function RegisterPage() {
  const { profile, loading, refresh } = useAuth();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && profile) router.replace(homeFor(profile.role));
  }, [profile, loading, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    // role and name go into user metadata; a database trigger creates the profile
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { role, display_name: displayName.trim() } },
    });
    setSubmitting(false);
    if (error) {
      setError(error.message);
      return;
    }
    if (!data.session) {
      setNotice('Account created. Check your email to confirm it, then log in.');
      return;
    }
    await refresh();
  }

  return (
    <div className="mx-auto mt-8 max-w-sm">
      <h1 className="mb-6 text-2xl font-semibold">Create an account</h1>
      <Card>
        {notice ? (
          <div className="space-y-4 text-sm">
            <p className="rounded-lg bg-emerald-50 p-3 text-emerald-700">{notice}</p>
            <Link href="/login" className="font-medium text-brand-600 hover:underline">
              Go to login
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <span className="label">I am a</span>
              <div className="grid grid-cols-2 gap-2">
                {(['student', 'teacher'] as Role[]).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setRole(r)}
                    className={cx(
                      'rounded-lg border px-3 py-2 text-sm font-medium capitalize',
                      role === r ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-300 text-slate-600',
                    )}
                    aria-pressed={role === r}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="name">Display name</label>
              <input id="name" className="input" required maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" type="email" className="input" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" type="password" className="input" required minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <ErrorBox message={error} />}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create account'}
            </Button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm text-slate-500">
        Already registered?{' '}
        <Link href="/login" className="font-medium text-brand-600 hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PasswordInput, passwordRules, PasswordStrength } from '@/components/password';
import { Button, Card, cx, ErrorBox } from '@/components/ui';
import { Role } from '@/lib/api';
import { homeFor, REGISTERED_EMAIL_KEY, useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

function friendlyError(message: string) {
  if (/already registered|already exists/i.test(message)) return 'An account with this email already exists. Log in instead.';
  if (/rate limit|too many/i.test(message)) return 'Too many sign-up attempts. Wait a minute and try again.';
  return message;
}

export default function RegisterPage() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // while signing up we sign the new session out again, so don't follow it to the dashboard
  const registering = useRef(false);

  useEffect(() => {
    if (!loading && profile && !registering.current) router.replace(homeFor(profile.role));
  }, [profile, loading, router]);

  const rules = useMemo(() => passwordRules(password, [displayName, email.split('@')[0]]), [password, displayName, email]);
  const passwordOk = rules.every((r) => r.ok);
  const confirmOk = confirm.length > 0 && confirm === password;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (!passwordOk) {
      setError('Choose a stronger password: it must meet every requirement below.');
      return;
    }
    if (!confirmOk) {
      setError('The two passwords do not match.');
      return;
    }
    setSubmitting(true);
    registering.current = true;
    // role and name go into user metadata; a database trigger creates the profile
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { role, display_name: displayName.trim() } },
    });
    if (error) {
      registering.current = false;
      setSubmitting(false);
      setError(friendlyError(error.message));
      return;
    }
    if (!data.session) {
      // email confirmation is switched on in Supabase
      setSubmitting(false);
      setNotice('Account created. Check your email to confirm it, then log in.');
      return;
    }
    // sign-up also signs in; end that session so the user logs in themselves
    await supabase.auth.signOut();
    try {
      sessionStorage.setItem(REGISTERED_EMAIL_KEY, email.trim());
    } catch {
      // storage blocked: the login page just won't prefill the email
    }
    router.replace('/login?registered=1');
  }

  return (
    <div className="mx-auto mt-8 max-w-md">
      <h1 className="mb-1 text-2xl font-semibold">Create an account</h1>
      <p className="mb-6 text-sm text-slate-500">Teachers create and assign quizzes. Students take them.</p>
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
            <fieldset>
              <legend className="label">I am a</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['student', 'teacher'] as Role[]).map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setRole(r)}
                    className={cx(
                      'rounded-lg border px-3 py-2 text-sm font-medium capitalize transition',
                      role === r ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50',
                    )}
                    aria-pressed={role === r}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="label" htmlFor="name">Display name</label>
              <input id="name" className="input" required maxLength={80} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              <p className="mt-1 text-xs text-slate-500">Shown on leaderboards and to your teacher.</p>
            </div>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" type="email" className="input" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <PasswordInput
                id="password"
                required
                autoComplete="new-password"
                aria-describedby="password-help"
                aria-invalid={touched && !passwordOk}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <PasswordStrength password={password} rules={rules} />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Confirm password</label>
              <PasswordInput
                id="confirm"
                required
                autoComplete="new-password"
                aria-invalid={confirm.length > 0 && !confirmOk}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={cx(confirm.length > 0 && !confirmOk && 'border-red-400 focus:border-red-500 focus:ring-red-100')}
              />
              {confirm.length > 0 && !confirmOk && <p className="mt-1 text-xs text-red-600">Passwords don&apos;t match.</p>}
            </div>
            {error && <ErrorBox message={error} />}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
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

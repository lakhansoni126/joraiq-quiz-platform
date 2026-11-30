'use client';

import { useState } from 'react';
import { cx } from '@/components/ui';

export interface PasswordRule {
  id: string;
  label: string;
  ok: boolean;
}

const COMMON = ['password', 'qwerty', '123456', '12345678', 'letmein', 'welcome', 'admin', 'iloveyou', 'abc123', 'joraiq'];

/** Rules a new password must pass. `context` holds values it must not contain (name, email). */
export function passwordRules(password: string, context: string[] = []): PasswordRule[] {
  const lower = password.toLowerCase();
  const personal = context
    .map((c) => c.trim().toLowerCase())
    .filter((c) => c.length >= 3)
    .some((c) => lower.includes(c));
  return [
    { id: 'length', label: 'At least 8 characters', ok: password.length >= 8 },
    { id: 'lower', label: 'A lowercase letter', ok: /[a-z]/.test(password) },
    { id: 'upper', label: 'An uppercase letter', ok: /[A-Z]/.test(password) },
    { id: 'number', label: 'A number', ok: /\d/.test(password) },
    { id: 'symbol', label: 'A symbol (e.g. ! @ # $)', ok: /[^A-Za-z0-9]/.test(password) },
    {
      id: 'personal',
      label: 'Not your name, email or a common password',
      ok: password.length > 0 && !personal && !COMMON.some((c) => lower.includes(c)),
    },
  ];
}

export function passwordScore(password: string, rules: PasswordRule[]) {
  if (!password) return 0;
  const passed = rules.filter((r) => r.ok).length;
  // 0-4: weak, fair, good, strong; long passwords get a bonus
  let score = passed <= 3 ? 1 : passed <= 5 ? 2 : 3;
  if (score === 3 && password.length >= 12) score = 4;
  return score;
}

const LEVELS = [
  { label: '', bar: 'bg-slate-200', text: 'text-slate-500' },
  { label: 'Weak', bar: 'bg-red-500', text: 'text-red-600' },
  { label: 'Fair', bar: 'bg-amber-500', text: 'text-amber-600' },
  { label: 'Good', bar: 'bg-emerald-500', text: 'text-emerald-600' },
  { label: 'Strong', bar: 'bg-emerald-600', text: 'text-emerald-700' },
];

export function PasswordStrength({ password, rules }: { password: string; rules: PasswordRule[] }) {
  const score = passwordScore(password, rules);
  const level = LEVELS[score];
  return (
    <div className="mt-2 space-y-2" id="password-help">
      <div className="flex items-center gap-3">
        <div className="grid flex-1 grid-cols-4 gap-1" aria-hidden>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={cx('h-1.5 rounded-full transition-colors', i <= score ? level.bar : 'bg-slate-200')} />
          ))}
        </div>
        <span className={cx('w-14 text-right text-xs font-medium', level.text)} aria-live="polite">
          {level.label}
        </span>
      </div>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {rules.map((r) => (
          <li key={r.id} className={cx('flex items-center gap-1.5', r.ok ? 'text-emerald-700' : 'text-slate-500')}>
            <span aria-hidden className="w-3 text-center">{r.ok ? '✓' : '○'}</span>
            <span>
              {r.label}
              <span className="sr-only">{r.ok ? ' (done)' : ' (missing)'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Password field with a show/hide toggle. */
export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={cx('input pr-16', props.className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-slate-500 hover:text-slate-700"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
      >
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

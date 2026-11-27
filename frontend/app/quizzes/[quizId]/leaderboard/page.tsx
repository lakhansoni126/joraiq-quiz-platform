'use client';

import { useParams } from 'next/navigation';
import { Card, cx, EmptyState, ErrorBox, LinkButton, PageHeader, pct, Spinner } from '@/components/ui';
import { Leaderboard } from '@/lib/api';
import { homeFor, RequireRole, useAuth } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

const medal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null);

function LeaderboardView() {
  const { quizId } = useParams<{ quizId: string }>();
  const { profile } = useAuth();
  const { data, error, loading, reload } = useApi<Leaderboard>(`/quizzes/${quizId}/leaderboard`);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error.message} onRetry={error.status >= 500 || error.status === 0 ? reload : undefined} />;
  if (!data) return null;

  return (
    <>
      <PageHeader
        title={`Leaderboard: ${data.quiz.title}`}
        subtitle={
          profile?.role === 'student'
            ? data.currentUserRank
              ? `Your rank: #${data.currentUserRank} of ${data.entries.length}`
              : 'Submit the quiz to appear on the leaderboard.'
            : `${data.entries.length} completed attempt(s)`
        }
        action={<LinkButton href={profile ? homeFor(profile.role) : '/'} variant="secondary">Back</LinkButton>}
      />
      {data.entries.length === 0 ? (
        <EmptyState title="No completed attempts yet" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Rank</th>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">Correct</th>
                <th className="px-5 py-3">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.entries.map((e, i) => (
                <tr key={i} className={cx(e.isCurrentUser && 'bg-brand-50 font-semibold')}>
                  <td className="px-5 py-3">
                    #{e.rank} {medal(e.rank)}
                  </td>
                  <td className="px-5 py-3">
                    {e.displayName}
                    {e.isCurrentUser && <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs text-white">You</span>}
                  </td>
                  <td className="px-5 py-3">{e.correctCount} / {e.totalQuestions}</td>
                  <td className="px-5 py-3">{pct(e.accuracy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="mt-3 text-xs text-slate-500">Ranked by accuracy. Students with the same accuracy share a rank.</p>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole>
      <LeaderboardView />
    </RequireRole>
  );
}

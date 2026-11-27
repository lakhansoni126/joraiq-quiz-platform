export interface RankInput {
  studentId: string;
  displayName: string;
  correctCount: number;
  totalQuestions: number;
  accuracy: number;
}

export interface RankedEntry extends RankInput {
  rank: number;
}

/**
 * Standard competition ranking ("1224"): highest accuracy first, equal
 * accuracy shares a rank, and the next rank skips accordingly.
 * Ties are listed alphabetically so the order is stable.
 */
export function rankByAccuracy(rows: RankInput[]): RankedEntry[] {
  const sorted = [...rows].sort(
    (a, b) => b.accuracy - a.accuracy || a.displayName.localeCompare(b.displayName) || a.studentId.localeCompare(b.studentId),
  );

  const ranked: RankedEntry[] = [];
  sorted.forEach((row, index) => {
    const previous = ranked[index - 1];
    const rank = previous && previous.accuracy === row.accuracy ? previous.rank : index + 1;
    ranked.push({ ...row, rank });
  });
  return ranked;
}

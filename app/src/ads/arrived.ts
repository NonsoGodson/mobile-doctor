export type RewardKind = 'camera_save' | 'trend_day';
export interface Snap { credits: number; pass: string | null }

export const snap = (s: { rewards?: { cameraCredits: number; trendPassUntil: string | null } } | null | undefined): Snap => ({
  credits: s?.rewards?.cameraCredits ?? 0,
  pass: s?.rewards?.trendPassUntil ?? null,
});

/** Whether the server's rewards moved since `before`. */
export function rewardArrived(kind: RewardKind, before: Snap, now: Snap): boolean {
  return kind === 'camera_save' ? now.credits > before.credits : now.pass !== null && now.pass !== before.pass;
}

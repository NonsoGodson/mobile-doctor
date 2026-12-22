import { useBilling } from '../billing/store';
import { rewardArrived, snap } from './arrived';
import type { RewardKind } from './arrived';
import { showRewarded } from './rewarded';

export type { RewardKind };
export type ClaimResult = 'granted' | 'pending' | 'closed' | 'unavailable';

/** Shows a video, then waits (up to about 20 seconds) for Google's message to reach our server. */
export async function claimReward(userId: string, kind: RewardKind): Promise<ClaimResult> {
  await useBilling.getState().load(true);
  const before = snap(useBilling.getState().status);
  const shown = await showRewarded(userId, kind);
  if (shown !== 'earned') return shown;
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    await useBilling.getState().load(true);
    if (rewardArrived(kind, before, snap(useBilling.getState().status))) return 'granted';
  }
  return 'pending';
}

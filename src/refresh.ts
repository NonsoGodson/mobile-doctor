export type RefreshDecision = 'ok' | 'grace' | 'reuse' | 'expired' | 'unknown';

export interface RefreshRow {
  revoked_at: Date | string | null;
  expires_at: Date | string;
}

/** Two tabs, or a retried request, can send the same refresh token twice within moments. */
export const GRACE_MS = 10_000;

/**
 * Refresh tokens are single-use. A token used again long after it was spent means it was copied, so every session
 * is ended ('reuse'). A token spent only seconds ago is almost always a second tab or a retry after a slow network,
 * so it gets a fresh pair without ending anything ('grace'). That is a small, deliberate trade-off.
 */
export function decideRefresh(row: RefreshRow | undefined, now = Date.now(), graceMs = GRACE_MS): RefreshDecision {
  if (!row) return 'unknown';
  if (row.revoked_at) return now - new Date(row.revoked_at).getTime() <= graceMs ? 'grace' : 'reuse';
  if (new Date(row.expires_at).getTime() < now) return 'expired';
  return 'ok';
}

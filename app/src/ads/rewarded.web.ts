export type ShowResult = 'earned' | 'closed' | 'unavailable';
export const showRewarded = async (_userId: string, _kind: string): Promise<ShowResult> => 'unavailable';

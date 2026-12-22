import { create } from 'zustand';

/** True once the person's ad choices are settled and the ad system may be asked for ads. */
export const useAds = create<{ ready: boolean }>(() => ({ ready: false }));

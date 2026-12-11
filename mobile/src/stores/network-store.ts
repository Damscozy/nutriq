import { create } from 'zustand';

interface NetworkState {
  /** null until NetInfo reports */
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
  setState: (s: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void;
}

export const useNetworkStore = create<NetworkState>((set) => ({
  isConnected: null,
  isInternetReachable: null,
  setState: (s) => set(s),
}));

/** Treat unknown as online so requests are attempted; the client surfaces NETWORK_ERROR if they fail. */
export function isOnlineNow(): boolean {
  const { isConnected, isInternetReachable } = useNetworkStore.getState();
  if (isConnected === false) return false;
  if (isInternetReachable === false) return false;
  return true;
}

export function useIsOnline(): boolean {
  return useNetworkStore((s) => s.isConnected !== false && s.isInternetReachable !== false);
}

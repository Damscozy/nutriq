import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { isOnlineNow, useIsOnline, useNetworkStore } from '../network-store';

function OnlineProbe() {
  const online = useIsOnline();
  return <Text>{online ? 'online' : 'offline'}</Text>;
}

describe('network-store', () => {
  beforeEach(() => {
    useNetworkStore.getState().setState({ isConnected: null, isInternetReachable: null });
  });

  it('treats unknown connectivity as online and false as offline', () => {
    expect(isOnlineNow()).toBe(true);

    useNetworkStore.getState().setState({ isConnected: false, isInternetReachable: true });
    expect(isOnlineNow()).toBe(false);

    useNetworkStore.getState().setState({ isConnected: true, isInternetReachable: false });
    expect(isOnlineNow()).toBe(false);

    useNetworkStore.getState().setState({ isConnected: true, isInternetReachable: true });
    expect(isOnlineNow()).toBe(true);
  });

  it('updates useIsOnline hook when store changes', async () => {
    await render(<OnlineProbe />);
    expect(screen.getByText('online')).toBeTruthy();

    await act(() => {
      useNetworkStore.getState().setState({ isConnected: false, isInternetReachable: false });
    });
    expect(await screen.findByText('offline')).toBeTruthy();
  });
});

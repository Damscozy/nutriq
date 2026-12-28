import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Updates from 'expo-updates';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SheetsHidden } from '@/components/ui/BottomSheet';
import { ToastHost } from '@/components/ui/Toast';
import { renderWithProviders } from '@/test-utils/render';
import { useUpdateNotice } from '../presentation/viewmodels/useUpdateNotice';

jest.mock('expo-updates', () => ({ isEnabled: true, useUpdates: jest.fn(), reloadAsync: jest.fn(async () => undefined) }));

function App({ locked = false }: { locked?: boolean }) {
  useUpdateNotice();
  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <SheetsHidden value={locked}>
        <ToastHost />
      </SheetsHidden>
    </SafeAreaProvider>
  );
}

const pending = (isUpdatePending: boolean) => (Updates.useUpdates as jest.Mock).mockReturnValue({ isUpdatePending });

it('says nothing until a new version is downloaded, then restarts only when asked', async () => {
  pending(false);
  const { rerender } = await renderWithProviders(<App />);
  expect(screen.queryByText('Update available')).toBeNull();

  pending(true);
  await rerender(<App />);
  expect(screen.getByText('Update available')).toBeOnTheScreen();
  expect(Updates.reloadAsync).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Restart' }));
  expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
});

it('waits for the app to be unlocked, then leaves after ten seconds', async () => {
  jest.useFakeTimers();
  pending(true);
  const { rerender } = await renderWithProviders(<App locked />);
  await act(async () => jest.advanceTimersByTime(11_000));
  expect(screen.queryByText('Update available')).toBeNull();

  await rerender(<App />);
  expect(screen.getByText('Update available')).toBeOnTheScreen();
  await act(async () => jest.advanceTimersByTime(10_000));
  expect(screen.queryByText('Update available')).toBeNull();
  jest.useRealTimers();
});
